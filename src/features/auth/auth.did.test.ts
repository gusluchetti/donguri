import { describe, expect, it } from "vitest";
import { didDocumentUrl, handleFromDocument } from "./auth.did";

describe("didDocumentUrl", () => {
  it("knows did:plc and did:web", () => {
    expect(didDocumentUrl("did:plc:abc123")).toBe("https://plc.directory/did%3Aplc%3Aabc123");
    expect(didDocumentUrl("did:web:example.com")).toBe("https://example.com/.well-known/did.json");
    expect(didDocumentUrl("did:web:example.com:user:ann")).toBe(
      "https://example.com/user/ann/did.json",
    );
    expect(didDocumentUrl("did:web:localhost%3A8080")).toBe(
      "https://localhost:8080/.well-known/did.json",
    );
  });

  it("refuses other methods and hosts that would change the URL", () => {
    expect(didDocumentUrl("did:key:z6Mk")).toBeNull();
    expect(didDocumentUrl("did:web:")).toBeNull();
    expect(didDocumentUrl("did:web:evil.example%2Fpath")).toBeNull();
    expect(didDocumentUrl("did:web:user%40evil.example")).toBeNull();
  });
});

describe("handleFromDocument", () => {
  it("takes the at:// name", () => {
    expect(handleFromDocument({ alsoKnownAs: ["https://x.example", "at://ann.bsky.social"] })).toBe(
      "ann.bsky.social",
    );
  });

  it("returns null when there is none", () => {
    expect(handleFromDocument({})).toBeNull();
    expect(handleFromDocument({ alsoKnownAs: ["at://"] })).toBeNull();
    expect(handleFromDocument(null)).toBeNull();
  });
});
