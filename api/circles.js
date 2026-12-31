import { neon } from "@neondatabase/serverless";

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const CURRENCY_RE = /^[A-Z0-9]{2,10}$/;

function validateCircleInput(body) {
  if (!body || typeof body !== "object") {
    return { error: "Request body must be a JSON object." };
  }
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const currency = typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "USDC";
  const contributionCents = Number(body.contributionCents);
  const memberCount = Number(body.memberCount);

  if (!ID_RE.test(id)) {
    return { error: "id must be 1-64 alphanumeric, hyphen, or underscore characters." };
  }
  if (name.length < 1 || name.length > 100) {
    return { error: "name must be 1-100 characters." };
  }
  if (!CURRENCY_RE.test(currency)) {
    return { error: "currency must be 2-10 uppercase letters or digits." };
  }
  if (!Number.isInteger(contributionCents) || contributionCents <= 0) {
    return { error: "contributionCents must be a positive integer." };
  }
  if (!Number.isInteger(memberCount) || memberCount < 2 || memberCount > 65535) {
    return { error: "memberCount must be an integer between 2 and 65535." };
  }

  return {
    value: { id, name, currency, contributionCents, memberCount },
  };
}

export default async function handler(request, response) {
  if (request.method === "GET") {
    if (!process.env.DATABASE_URL) {
      return response.status(200).json({
        status: "not_configured",
        circles: [],
        message: "Configure DATABASE_URL to load stored circle metadata.",
      });
    }

    try {
      const sql = neon(process.env.DATABASE_URL);
      const circles = await sql`
        SELECT id, name, contribution_cents, currency, member_count, created_at
        FROM circles
        ORDER BY created_at DESC
        LIMIT 50
      `;
      const cycles = await sql`
        SELECT circle_id, cycle_number, status, opens_at, settled_at
        FROM cycles
        ORDER BY circle_id, cycle_number DESC
        LIMIT 200
      `;

      const cyclesByCircle = new Map();
      for (const cycle of cycles) {
        const list = cyclesByCircle.get(cycle.circle_id) ?? [];
        list.push({
          cycleNumber: cycle.cycle_number,
          status: cycle.status,
          opensAt: cycle.opens_at,
          settledAt: cycle.settled_at,
        });
        cyclesByCircle.set(cycle.circle_id, list);
      }

      return response.status(200).json({
        status: "connected",
        circles: circles.map((circle) => ({
          id: circle.id,
          name: circle.name,
          contributionCents: circle.contribution_cents,
          currency: circle.currency,
          memberCount: circle.member_count,
          createdAt: circle.created_at,
          cycles: cyclesByCircle.get(circle.id) ?? [],
        })),
      });
    } catch (error) {
      console.error("Failed to list circles", error);
      return response.status(503).json({
        status: "unavailable",
        message: "Could not read circle metadata from Neon.",
      });
    }
  }

  if (request.method === "POST") {
    if (!process.env.DATABASE_URL) {
      return response.status(503).json({
        status: "not_configured",
        message: "Configure DATABASE_URL before saving circle metadata.",
      });
    }

    const parsed = validateCircleInput(request.body);
    if (parsed.error) {
      return response.status(400).json({ message: parsed.error });
    }

    const { id, name, contributionCents, currency, memberCount } = parsed.value;
    try {
      const sql = neon(process.env.DATABASE_URL);
      const [created] = await sql`
        INSERT INTO circles (id, name, contribution_cents, currency, member_count)
        VALUES (${id}, ${name}, ${contributionCents}, ${currency}, ${memberCount})
        ON CONFLICT (id) DO NOTHING
        RETURNING id, name, contribution_cents, currency, member_count, created_at
      `;
      if (!created) {
        return response.status(409).json({ message: "A circle with this id already exists." });
      }
      return response.status(201).json({
        circle: {
          id: created.id,
          name: created.name,
          contributionCents: created.contribution_cents,
          currency: created.currency,
          memberCount: created.member_count,
          createdAt: created.created_at,
          cycles: [],
        },
      });
    } catch (error) {
      console.error("Failed to create circle", error);
      return response.status(503).json({
        status: "unavailable",
        message: "Could not save circle metadata to Neon.",
      });
    }
  }

  response.setHeader("Allow", "GET, POST");
  return response.status(405).json({ message: "Method not allowed." });
}
