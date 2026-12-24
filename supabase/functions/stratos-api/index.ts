import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Redis } from "npm:@upstash/redis@1.41.1";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const batchSecret = Deno.env.get("STRATOS_BATCH_SECRET");
const proxySecret = Deno.env.get("STRATOS_PROXY_SECRET");
const pilotRankLevels: Record<string, number> = {
  "Training FO": 1,
  "First Officer": 2,
  Captain: 3,
  "Senior Captain": 4,
};

if (!supabaseUrl || !serviceRoleKey || !anonKey) {
  throw new Error("Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_ANON_KEY.");
}

const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const redisUrl = Deno.env.get("UPSTASH_REDIS_REST_URL");
const redisToken = Deno.env.get("UPSTASH_REDIS_REST_TOKEN");
const redis = redisUrl && redisToken
  ? new Redis({ url: redisUrl, token: redisToken, retry: { retries: 1, backoff: () => 100 } })
  : null;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly state?: number) {
    super(message);
  }
}

function respond(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  if (status === 204) return new Response(null, { status, headers: corsHeaders });
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders },
  });
}

function getRoutePath(request: Request) {
  const pathname = new URL(request.url).pathname;
  // Supabase passes the path as /stratos-api/..., without /functions/v1.
  let route = pathname.replace(/^(?:\/functions\/v1)?\/stratos-api(?=\/|$)/, "");
  route = route.replace(/^\/api\/stratos(?=\/|$)/, "");
  return route || "/";
}

async function readJson(request: Request) {
  try {
    return await request.json() as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "A valid JSON request body is required.");
  }
}

function requiredString(value: unknown, name: string) {
  if (typeof value !== "string" || !value.trim()) throw new ApiError(422, `${name} is required.`);
  return value.trim();
}

function checked<T>(result: { data: T; error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function getPilot(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new ApiError(401, "A pilot API token is required.");
  const tokenHash = await sha256(token);
  const session = checked(await db.from("acars_sessions")
    .select("user_id, expires_at")
    .eq("token_hash", tokenHash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle());
  if (!session) throw new ApiError(401, "The pilot API token is invalid or expired.");
  const profile = checked(await db.from("profiles")
    .select("user_id, pilot_number, full_name, callsign, role, status, rank, rank_level")
    .eq("user_id", session.user_id)
    .maybeSingle());
  if (!profile || profile.status !== "active") throw new ApiError(401, "This pilot account is not active.");
  return profile;
}

async function getProfileForUserId(userId: string) {
  const profile = checked(await db.from("profiles")
    .select("user_id, pilot_number, full_name, callsign, role, status, rank, rank_level")
    .eq("user_id", userId)
    .maybeSingle());
  if (!profile) throw new ApiError(401, "This pilot account is not active.");
  return profile;
}

function pilotDetails(profile: Record<string, unknown>, email = "") {
  return {
    db_id: profile.pilot_number,
    pilot_id: profile.callsign,
    first_name: String(profile.full_name).split(/\s+/)[0],
    last_name: String(profile.full_name).split(/\s+/).slice(1).join(" "),
    email,
    rank: profile.rank,
    rank_level: profile.rank_level,
    rank_image: "",
    avatar: "",
    profile_url: "",
  };
}

// Allows 5 sign-in attempts per minute per client. Uses Upstash Redis when its
// secrets are set, and the database limiter if they are not or Redis fails.
async function loginLimiter(bucket: string) {
  if (redis) {
    const key = `bba:login:${bucket}`;
    try {
      // MULTI creates the 60-second window and counts this attempt atomically.
      const [, attempts] = await redis.multi()
        .set(key, 0, { ex: 60, nx: true })
        .incr(key)
        .exec<[unknown, number]>();
      return {
        allowed: attempts <= 5,
        fail: async () => {}, // already counted above
        clear: async () => {
          await redis.del(key).catch((error) => console.error("Upstash reset failed:", error));
        },
      };
    } catch (error) {
      console.error("Upstash unavailable, using the database limiter:", error);
    }
  }
  return {
    allowed: Boolean(checked(await db.rpc("acars_login_allowed", { p_bucket: bucket }))),
    fail: async () => {
      checked(await db.rpc("record_acars_login_failure", { p_bucket: bucket }));
    },
    clear: async () => {
      checked(await db.rpc("clear_acars_login_attempt", { p_bucket: bucket }));
    },
  };
}

async function login(request: Request) {
  const body = await readJson(request);
  const username = requiredString(body.username, "username");
  const password = requiredString(body.password, "password");
  // Trust the proxy's client IP only when it proves it knows the shared secret.
  const fromProxy = proxySecret
    && safeEqual(request.headers.get("x-bba-proxy-secret") ?? "", proxySecret);
  const clientIp = (fromProxy ? request.headers.get("x-bba-client-ip") : null)
    ?? request.headers.get("cf-connecting-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim()
    ?? "unknown";
  const limiter = await loginLimiter(await sha256(clientIp));
  if (!limiter.allowed) throw new ApiError(429, "Too many sign-in attempts. Try again in a minute.");

  let email = username;
  if (!username.includes("@")) {
    const profile = checked(await db.from("profiles").select("user_id, status")
      .eq("callsign", username.toUpperCase()).maybeSingle());
    if (!profile) {
      await limiter.fail();
      throw new ApiError(401, "Invalid username or password.");
    }
    if (profile.status !== "active") throw new ApiError(401, "This pilot account is not active.");
    const user = checked(await db.auth.admin.getUserById(profile.user_id));
    if (!user.user.email) throw new ApiError(401, "Invalid username or password.");
    email = user.user.email;
  }

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: anonKey },
    body: JSON.stringify({ email, password }),
  });
  if (!authResponse.ok) {
    await limiter.fail();
    throw new ApiError(401, "Invalid username or password.");
  }
  const authData = await authResponse.json();
  const profile = await getProfileForUserId(authData.user.id);
  if (profile.status !== "active") throw new ApiError(401, "This pilot account is not active.");
  await limiter.clear();

  const token = randomToken();
  const expiry = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365;
  checked(await db.from("acars_sessions").insert({
    token_hash: await sha256(token),
    user_id: profile.user_id,
    expires_at: new Date(expiry * 1000).toISOString(),
  }));
  return { ...pilotDetails(profile, email), token, expiry };
}

function routePhase(phase: string) {
  const phases: Record<string, string> = {
    BOARDING: "boarding",
    PUSH_BACK: "pushback",
    TAXI: "taxi",
    TAKE_OFF: "takeoff",
    CLIMB: "climb",
    CRUISE: "cruise",
    APPROACH: "approach",
    FINAL: "final",
    LANDED: "landed",
    DEBOARDING: "arrived",
    PAUSED: "paused",
  };
  return phases[phase] ?? null;
}

async function applyPosition(userId: string, body: Record<string, unknown>, recordedAt?: string) {
  const trackingId = requiredString(body.uuid, "uuid");
  const flight = checked(await db.from("flight_logs")
    .select("id, booking_id, status, block_off_time, block_on_time")
    .eq("id", trackingId)
    .eq("pilot_id", userId)
    .maybeSingle());
  if (!flight) throw new ApiError(404, "Flight not found.");
  if (!["in_progress"].includes(flight.status)) {
    throw new ApiError(409, "Flight is no longer in progress.", 1);
  }

  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new ApiError(422, "A valid latitude and longitude are required.");
  }
  const phase = typeof body.phase === "string" ? body.phase : "";
  const position = {
    flight_id: flight.id,
    recorded_at: recordedAt ?? new Date().toISOString(),
    phase,
    latitude,
    longitude,
    heading: Number.isFinite(Number(body.heading)) ? Number(body.heading) : null,
    altitude: Number.isFinite(Number(body.altitude)) ? Number(body.altitude) : null,
    ground_speed: Number.isFinite(Number(body.ground_speed)) ? Number(body.ground_speed) : null,
  };
  checked(await db.from("flight_positions").insert(position));
  const update: Record<string, unknown> = {
    last_latitude: latitude,
    last_longitude: longitude,
    last_altitude: position.altitude,
    last_ground_speed: position.ground_speed,
    updated_at: new Date().toISOString(),
  };
  const mappedPhase = routePhase(phase);
  if (mappedPhase) update.last_phase = mappedPhase;
  if (["PUSH_BACK", "TAXI"].includes(phase) && !flight.block_off_time) update.block_off_time = position.recorded_at;
  if (phase === "DEBOARDING" && !flight.block_on_time) update.block_on_time = position.recorded_at;
  checked(await db.from("flight_logs").update(update).eq("id", flight.id));
}

async function startFlight(userId: string, body: Record<string, unknown>) {
  const bookingId = Number(body.bid_id);
  if (!Number.isSafeInteger(bookingId) || bookingId < 1) throw new ApiError(422, "A valid bid_id is required.");
  const booking = checked(await db.from("bookings")
    .select("*, aircraft(id, icao, name, registration, minimum_rank)")
    .eq("id", bookingId)
    .eq("pilot_id", userId)
    .maybeSingle());
  if (!booking) throw new ApiError(404, "Booking not found.");
  const active = checked(await db.from("flight_logs")
    .select("id")
    .eq("booking_id", bookingId)
    .eq("pilot_id", userId)
    .eq("status", "in_progress")
    .maybeSingle());
  if (active) return { tracking_id: active.id };
  if (!booking.departure_time) throw new ApiError(422, "A training staff member must schedule this flight before it can start.");
  const profile = await getProfileForUserId(userId);
  if (profile.status !== "active") throw new ApiError(403, "Only active pilots can start a scheduled flight.");
  const route = checked(await db.from("route_catalog")
    .select("minimum_rank_level")
    .eq("departure_icao", booking.departure_icao)
    .eq("arrival_icao", booking.arrival_icao)
    .maybeSingle());
  if (!route) throw new ApiError(422, "This booking is not an approved KCLT route.");
  const assignedRankLevel = pilotRankLevels[String(booking.assigned_rank)];
  if (assignedRankLevel === undefined
    || assignedRankLevel < route.minimum_rank_level
    || Number(profile.rank_level) < assignedRankLevel) {
    throw new ApiError(422, "The assigned pilot rank does not meet the route minimum.");
  }
  if (booking.aircraft && booking.aircraft.minimum_rank > profile.rank_level) {
    throw new ApiError(422, "Your pilot rank does not meet the aircraft minimum.");
  }
  if (booking.status !== "booked") throw new ApiError(422, "This booking cannot be started.");
  if (!booking.aircraft) throw new ApiError(422, "An aircraft must be assigned before this booking can start.");

  const flight = checked(await db.from("flight_logs").insert({
    booking_id: booking.id,
    pilot_id: userId,
    callsign: profile.callsign,
    departure_icao: booking.departure_icao,
    arrival_icao: booking.arrival_icao,
    flight_date: new Date().toISOString().slice(0, 10),
    on_vatsim: body.on_vatsim === true,
    aircraft: booking.aircraft.name,
    simulator: String(body.simulator_version ?? ""),
    source: "stratos",
    status: "in_progress",
    acars_payload: { start: body },
  }).select("id").single());
  checked(await db.from("bookings").update({ status: "in_progress" }).eq("id", booking.id));
  return { tracking_id: flight.id };
}

async function completeFlight(userId: string, request: Request) {
  let body: Record<string, unknown>;
  if (request.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await request.formData();
    const payload = form.get("payload");
    if (typeof payload !== "string") throw new ApiError(422, "A JSON payload field is required.");
    try {
      body = JSON.parse(payload);
    } catch {
      throw new ApiError(422, "The flight payload is not valid JSON.");
    }
  } else {
    body = await readJson(request);
  }
  const trackingId = requiredString(body.tracking_id, "tracking_id");
  const flight = checked(await db.from("flight_logs").select("id, booking_id, status")
    .eq("id", trackingId).eq("pilot_id", userId).maybeSingle());
  if (!flight) throw new ApiError(404, "Flight not found.");
  if (flight.status !== "in_progress") throw new ApiError(409, "Flight is no longer in progress.", 1);

  const hours = Number(body.flight_time);
  if (!Number.isFinite(hours) || hours < 0 || hours > 100) throw new ApiError(422, "A valid flight_time is required.");
  const completeFields: Record<string, unknown> = {
    status: "needs_review",
    flight_time_hours: hours,
    landing_rate_fpm: Number.isFinite(Number(body.landing_rate)) ? Math.round(Number(body.landing_rate)) : null,
    fuel_used: Number.isFinite(Number(body.fuel_used)) ? Number(body.fuel_used) : null,
    block_fuel: Number.isFinite(Number(body.block_fuel)) ? Number(body.block_fuel) : null,
    zfw: Number.isFinite(Number(body.zfw)) ? Number(body.zfw) : null,
    block_off_time: typeof body.block_off_time === "string" ? body.block_off_time : null,
    block_on_time: typeof body.block_on_time === "string" ? body.block_on_time : null,
    comments: typeof body.comments === "string" ? body.comments.slice(0, 4000) : "",
    simulator: typeof body.simulator_version === "string" ? body.simulator_version.slice(0, 80) : "",
    acars_payload: body,
    updated_at: new Date().toISOString(),
  };
  checked(await db.from("flight_logs").update(completeFields).eq("id", flight.id));
  if (flight.booking_id) {
    checked(await db.from("bookings").update({ status: "completed" }).eq("id", flight.booking_id));
  }
}

// Great-circle distance in nautical miles; null if either airport has no coordinates.
function distanceNmi(from?: Record<string, any>, to?: Record<string, any>) {
  if (from?.latitude == null || from?.longitude == null || to?.latitude == null || to?.longitude == null) return null;
  const rad = Math.PI / 180;
  const h = Math.sin((to.latitude - from.latitude) * rad / 2) ** 2
    + Math.cos(from.latitude * rad) * Math.cos(to.latitude * rad)
    * Math.sin((to.longitude - from.longitude) * rad / 2) ** 2;
  return Math.round(2 * 3440.065 * Math.asin(Math.sqrt(h)));
}

// Shapes bookings the way Stratos expects them.
async function bookingPayloads(bookings: Record<string, any>[]) {
  const airports = checked(await db.from("airports").select("icao, latitude, longitude"));
  const byIcao = new Map(airports.map((airport) => [airport.icao, airport]));
  return bookings.map((booking) => {
    const distance = distanceNmi(byIcao.get(booking.departure_icao), byIcao.get(booking.arrival_icao))
      ?? booking.distance_nmi;
    // Stratos joins code + number, so the number must not repeat the airline code.
    const [, code = "BBA", number] = String(booking.flight_number).match(/^([A-Z]{2,3})?(.*)$/)!;
    return {
      bid_id: booking.id,
      code,
      number,
      departure_airport: booking.departure_icao,
      arrival_airport: booking.arrival_icao,
      route: booking.route ? booking.route.split(/\s+/) : [],
      flight_level: booking.flight_level,
      distance,
      // Same estimate as the staff form: 430 kt cruise plus 30 minutes.
      flight_time: booking.flight_time_hours
        ?? (distance == null ? null : Math.round((distance / 430 + 0.5) * 10) / 10),
      // Stratos looks the aircraft up by its ID in /data/aircraft.
      aircraft: booking.aircraft_id,
      aircraft_id: booking.aircraft_id,
      aircraft_changeable: true,
      departure_time: booking.departure_time,
      arrival_time: null,
      days_of_week: [],
      notes: "",
      logo_light: null,
      logo_dark: null,
    };
  });
}

async function handlePilotRoute(request: Request, route: string, method: string) {
  if (route === "/pilot/login" && method === "POST") return login(request);
  const pilot = await getPilot(request);

  if (route === "/pilot/verify" && method === "GET") {
    const authUser = checked(await db.auth.admin.getUserById(pilot.user_id));
    return pilotDetails(pilot, authUser.user.email ?? "");
  }
  if (route === "/pilot/statistics" && method === "GET") {
    const flights = checked(await db.from("flight_logs").select("flight_time_hours, landing_rate_fpm, arrival_icao")
      .eq("pilot_id", pilot.user_id).in("status", ["accepted", "needs_review"]));
    const rates = flights.map((item) => item.landing_rate_fpm).filter((value): value is number => value !== null);
    return {
      hours_flown: flights.reduce((sum, flight) => sum + (flight.flight_time_hours ?? 0), 0),
      flights_flown: flights.length,
      average_landing_rate: rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : null,
      pireps_filed: flights.length,
      total_pay: 0,
      location: flights.at(-1)?.arrival_icao ?? "KCLT",
      flight_streak: null,
      ff_level: null,
      ff_status: null,
      rank_image: "",
    };
  }
  if (route === "/data/aircraft" && method === "GET") {
    return checked(await db.from("aircraft")
      .select("id, icao, name, registration, minimum_rank")
      .eq("active", true)).map((aircraft) => ({
        id: aircraft.id,
        code: aircraft.icao,
        name: aircraft.name,
        registration: aircraft.registration,
        minimum_rank: aircraft.minimum_rank,
        service_ceiling: null,
        maximum_passengers: null,
        maximum_cargo: null,
      }));
  }
  if (route === "/data/airports" && method === "GET") {
    return checked(await db.from("airports").select("icao, name, latitude, longitude")
      .eq("active", true)).map((airport) => ({
        code: airport.icao,
        name: airport.name,
        latitude: airport.latitude,
        longitude: airport.longitude,
      }));
  }
  if (["/data/news", "/data/announcements"].includes(route) && method === "GET") return [];

  if (route === "/flights/bookings" && method === "GET") {
    const bookings = checked(await db.from("bookings")
      .select("*")
      .eq("pilot_id", pilot.user_id)
      .eq("status", "booked")
      .order("created_at", { ascending: false }));
    return bookingPayloads(bookings);
  }

  const aircraftMatch = route.match(/^\/flights\/bookings\/(\d+)\/aircraft$/);
  if (aircraftMatch && method === "GET") {
    const booking = checked(await db.from("bookings").select("id, aircraft_id")
      .eq("id", Number(aircraftMatch[1])).eq("pilot_id", pilot.user_id).maybeSingle());
    if (!booking) throw new ApiError(404, "Booking not found.");
    const aircraft = checked(await db.from("aircraft").select("id, name, registration, icao, minimum_rank")
      .eq("active", true).lte("minimum_rank", pilot.rank_level));
    return {
      changeable: true,
      aircraft: aircraft.map((item) => ({
        id: item.id,
        name: item.name,
        registration: item.registration,
        icao: item.icao,
        subfleet: "",
      })),
    };
  }
  if (route === "/flights/change-aircraft" && method === "POST") {
    const body = await readJson(request);
    const bidId = Number(body.bid_id);
    const aircraftId = Number(body.aircraft_id);
    const booking = checked(await db.from("bookings").select("id, status")
      .eq("id", bidId).eq("pilot_id", pilot.user_id).maybeSingle());
    if (!booking) throw new ApiError(404, "Booking not found.");
    if (booking.status !== "booked") throw new ApiError(422, "Aircraft cannot be changed after a flight starts.");
    const aircraft = checked(await db.from("aircraft").select("id, name, icao, registration, minimum_rank")
      .eq("id", aircraftId).eq("active", true).maybeSingle());
    if (!aircraft) throw new ApiError(422, "Aircraft is not available.");
    if (aircraft.minimum_rank > pilot.rank_level) throw new ApiError(422, "Your pilot rank does not meet the aircraft minimum.");
    checked(await db.from("bookings").update({ aircraft_id: aircraftId }).eq("id", bidId));
    const updated = checked(await db.from("bookings").select("*").eq("id", bidId).single());
    return (await bookingPayloads([updated]))[0];
  }
  if (route === "/flights/unbook" && method === "POST") {
    const body = await readJson(request);
    const bidId = Number(body.bid_id);
    const booking = checked(await db.from("bookings").select("id, status")
      .eq("id", bidId).eq("pilot_id", pilot.user_id).maybeSingle());
    if (!booking) throw new ApiError(404, "Booking not found.");
    if (booking.status !== "booked") throw new ApiError(422, "An active flight cannot be unbooked.");
    checked(await db.from("bookings").update({ status: "cancelled" }).eq("id", bidId));
    return { bid_id: bidId };
  }
  if (route === "/flights/start" && method === "POST") return startFlight(pilot.user_id, await readJson(request));
  if (route === "/flights/update" && method === "POST") {
    await applyPosition(pilot.user_id, await readJson(request));
    return null;
  }
  if (route === "/flights/complete" && method === "POST") {
    await completeFlight(pilot.user_id, request);
    return null;
  }
  if (route === "/flights/cancel" && method === "POST") {
    const body = request.headers.get("content-type")?.includes("application/json") ? await readJson(request) : {};
    let query = db.from("flight_logs").select("id, booking_id")
      .eq("pilot_id", pilot.user_id).eq("status", "in_progress");
    if (typeof body.tracking_id === "string") query = query.eq("id", body.tracking_id);
    else query = query.order("updated_at", { ascending: false }).limit(1);
    const flight = checked(await query.maybeSingle());
    if (!flight) throw new ApiError(404, "No flight is in progress.");
    checked(await db.from("flight_logs").update({ status: "cancelled" }).eq("id", flight.id));
    if (flight.booking_id) checked(await db.from("bookings").update({ status: "booked" }).eq("id", flight.booking_id));
    return null;
  }
  throw new ApiError(404, "Stratos API route not found.");
}

async function handleBatchPositions(request: Request) {
  if (!batchSecret) throw new ApiError(503, "Batched positions are not enabled for this airline.");
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!safeEqual(supplied, batchSecret)) throw new ApiError(401, "Invalid batch secret.");
  const body = await readJson(request);
  if (!Array.isArray(body.flights)) throw new ApiError(422, "A flights array is required.");
  const results = [];
  for (const batchFlight of body.flights) {
    const uuid = typeof batchFlight?.uuid === "string" ? batchFlight.uuid : "";
    try {
      const pilotNumber = Number(batchFlight?.pilot_id);
      const pilot = Number.isSafeInteger(pilotNumber)
        ? checked(await db.from("profiles").select("user_id").eq("pilot_number", pilotNumber).maybeSingle())
        : null;
      if (!pilot) {
        results.push({ uuid, status: "not_found" });
        continue;
      }
      if (!Array.isArray(batchFlight.positions)) throw new ApiError(422, "Positions must be an array.");
      for (const position of batchFlight.positions) {
        await applyPosition(pilot.user_id, position, position.recorded_at);
      }
      results.push({ uuid, status: "ok" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) results.push({ uuid, status: "not_found" });
      else if (error instanceof ApiError && error.status === 409) results.push({ uuid, status: "not_in_progress", state: error.state });
      else results.push({ uuid, status: "error", message: error instanceof Error ? error.message : "Unable to update flight." });
    }
  }
  return { results };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const route = getRoutePath(request);
    if (route === "/" && request.method === "GET") {
      return respond({ handler: "Stratos", api_version: "1.0.0", module: "BBA Stratos API", phpvms: "7.0.10-compatible" });
    }
    if (route === "/flights/positions" && request.method === "POST") {
      return respond(await handleBatchPositions(request));
    }
    const result = await handlePilotRoute(request, route, request.method);
    return result === null ? respond(null, 204) : respond(result);
  } catch (error) {
    if (error instanceof ApiError) {
      const body: Record<string, unknown> = { message: error.message };
      if (error.state !== undefined) body.state = error.state;
      const headers = error.status === 429 ? { "Retry-After": "60" } : {};
      return respond(body, error.status, headers);
    }
    console.error("Stratos API request failed:", error);
    return respond({ message: "The Stratos API could not process this request." }, 500);
  }
});
