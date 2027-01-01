import { auth } from "@clerk/nextjs/server";
import type { NextRequest } from "next/server";

const read =
  /^\/api\/projects(?:\/[0-9]+(?:\/(?:summary|architecture|graph|impact(?:\/details)?|changes\/(?:history|saved|tests|risk)))?)?$/;
const write =
  /^\/api\/projects\/(?:github-import|[0-9]+\/(?:graph|scan|changes\/compare))$/;
const remove = /^\/api\/projects\/[0-9]+$/;

async function forward(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const method = req.method;
  const allowed =
    method === "GET"
      ? read
      : method === "POST"
        ? write
        : method === "DELETE"
          ? remove
          : null;
  if (!allowed?.test(pathname)) return new Response(null, { status: 404 });
  if (
    method !== "GET" &&
    req.headers.get("origin") !==
      (process.env.IMPACTGRAPH_ORIGIN || "http://localhost:3000")
  )
    return new Response(null, { status: 403 });

  const session = await auth();
  const token = session.userId ? await session.getToken() : null;
  if (!token) return new Response(null, { status: 401 });
  const backend = new URL(
    process.env.IMPACTGRAPH_BACKEND || "http://localhost:8080",
  );
  if (
    backend.protocol !== "https:" &&
    !(
      backend.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(backend.hostname)
    )
  )
    throw new Error("Use HTTPS for a remote ImpactGraph backend");
  const body = method === "POST" ? await req.text() : undefined;
  if (body && body.length > 8192) return new Response(null, { status: 413 });
  try {
    const response = await fetch(backend.origin + pathname + search, {
      method,
      body: body || undefined,
      signal: req.signal,
      cache: "no-store",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
    });
    return new Response(response.status === 204 ? null : response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("content-type") || "application/json",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ message: "Backend unavailable" }, { status: 502 });
  }
}
export { forward as GET, forward as POST, forward as DELETE };
