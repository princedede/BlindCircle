import { neon } from "@neondatabase/serverless";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ message: "Method not allowed." });
  }

  if (!process.env.DATABASE_URL) {
    return response.status(200).json({
      status: "not_configured",
      message: "Add DATABASE_URL in Vercel project settings.",
    });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`SELECT 1`;
    return response.status(200).json({ status: "connected" });
  } catch (error) {
    console.error("Neon health check failed", error);
    return response.status(503).json({
      status: "unavailable",
      message: "Neon could not be reached. Check the server-side connection string.",
    });
  }
}
