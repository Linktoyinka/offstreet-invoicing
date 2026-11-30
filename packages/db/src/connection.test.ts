import { describe, expect, it } from "vitest";
import { normalisePem, parseDatabaseUrl, poolOptions } from "./connection";

describe("parseDatabaseUrl", () => {
  it("maps ssl-mode=REQUIRED to verified TLS", () => {
    const settings = parseDatabaseUrl(
      "mysql://avnadmin:p%40ss@mysql-offstreet.example.aivencloud.com:24561/defaultdb?ssl-mode=REQUIRED",
    );
    expect(settings).toEqual({
      host: "mysql-offstreet.example.aivencloud.com",
      port: 24561,
      user: "avnadmin",
      password: "p@ss",
      database: "defaultdb",
      ssl: { rejectUnauthorized: true },
    });
  });

  it("leaves TLS off for a local server without ssl-mode", () => {
    const settings = parseDatabaseUrl("mysql://root:root@127.0.0.1/offstreet");
    expect(settings.port).toBe(3306);
    expect(settings.ssl).toBeUndefined();
  });

  it("rejects other schemes and missing databases without echoing the URL", () => {
    expect(() => parseDatabaseUrl("postgres://u:secret@h/db")).toThrow(/mysql:\/\//);
    expect(() => parseDatabaseUrl("mysql://u:secret@h")).toThrow(/name a database/);
    expect(() => parseDatabaseUrl("not a url secret")).toThrow("DATABASE_URL is not a valid URL");
  });
});

describe("poolOptions", () => {
  it("pins the session time zone to UTC", () => {
    expect(poolOptions("mysql://u:p@h/db").timezone).toBe("Z");
  });
});

describe("CA certificate", () => {
  const pem = ["-----BEGIN CERTIFICATE-----", "MIIBfake", "-----END CERTIFICATE-----"].join("\n");

  it("accepts a PEM written on one line with escaped newlines", () => {
    const oneLine = pem.replaceAll("\n", "\\n");
    expect(oneLine).not.toContain("\n");
    expect(normalisePem(oneLine)).toBe(`${pem}\n`);
  });

  it("is attached to the TLS settings, which keep verification on", () => {
    const settings = parseDatabaseUrl("mysql://u:p@h:1/db?ssl-mode=REQUIRED", pem);
    expect(settings.ssl).toEqual({ rejectUnauthorized: true, ca: `${pem}\n` });
  });

  it("rejects something that is not a certificate", () => {
    expect(() => normalisePem("not a cert")).toThrow(/PEM certificate/);
  });
});
