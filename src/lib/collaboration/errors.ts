export class ShareTokenInvalidError extends Error {
  constructor(message = "This sharing link is invalid or does not exist.") {
    super(message);
    this.name = "ShareTokenInvalidError";
  }
}

export class ShareTokenRevokedError extends Error {
  constructor(message = "This sharing link has been revoked by the project owner.") {
    super(message);
    this.name = "ShareTokenRevokedError";
  }
}

export class ShareTokenExpiredError extends Error {
  constructor(message = "This sharing link has expired.") {
    super(message);
    this.name = "ShareTokenExpiredError";
  }
}

export class DuplicateSubmissionError extends Error {
  constructor(message = "This submission has already been recorded.") {
    super(message);
    this.name = "DuplicateSubmissionError";
  }
}

export class CollaborationTargetNotFoundError extends Error {
  constructor(message = "The requested requirement or question was not found in this shared brief.") {
    super(message);
    this.name = "CollaborationTargetNotFoundError";
  }
}
