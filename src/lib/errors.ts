/** Thrown when order input is invalid (maps to HTTP 422). */
export class OrderInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderInputError";
  }
}

/** Thrown when a requested resource is not found (maps to HTTP 404). */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Thrown when attempting to remove the last item from an order (maps to HTTP 400). */
export class LastItemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LastItemError";
  }
}

/** Thrown when an operation conflicts with business rules or constraints (maps to HTTP 409). */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}
