import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { OrderInputError, NotFoundError, LastItemError, ConflictError } from "@/lib/errors";

/**
 * Map any error to a consistent HTTP response shape.
 * Returns { status, message } suitable for NextResponse.json.
 */
export function mapError(e: unknown): { status: number; message: string } {
  if (e instanceof OrderInputError) {
    return { status: 422, message: e.message };
  }

  if (e instanceof LastItemError) {
    return { status: 400, message: e.message };
  }

  if (e instanceof NotFoundError) {
    return { status: 404, message: e.message };
  }

  if (e instanceof ConflictError) {
    return { status: 409, message: e.message };
  }

  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2025" || e.code === "P2023") {
      return { status: 404, message: "Not found" };
    }
    if (e.code === "P2002") {
      return { status: 409, message: "That value already exists" };
    }
    if (e.code === "P2003") {
      return { status: 409, message: "This record is linked to other data." };
    }
  }

  // Catch-all: log and return generic 500
  console.error(e);
  return { status: 500, message: "Server error" };
}

/**
 * Convert an error to a NextResponse with JSON body.
 */
export function toErrorResponse(e: unknown): NextResponse {
  const { status, message } = mapError(e);
  return NextResponse.json({ error: message }, { status });
}
