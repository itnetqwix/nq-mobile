/**
 * npx tsx src/lib/auth/isDefinitiveAuthFailure.selfcheck.ts
 */
import { isDefinitiveAuthFailure } from "./isDefinitiveAuthFailure";
import { AxiosError } from "axios";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function axiosStatus(status: number): AxiosError {
  return new AxiosError("fail", undefined, undefined, undefined, {
    status,
    statusText: "x",
    headers: {},
    config: {} as never,
    data: {},
  });
}

assert(isDefinitiveAuthFailure(axiosStatus(401)) === true, "401 is definitive");
assert(isDefinitiveAuthFailure(axiosStatus(403)) === true, "403 is definitive");
assert(isDefinitiveAuthFailure(axiosStatus(500)) === false, "500 is not definitive");
assert(isDefinitiveAuthFailure(axiosStatus(404)) === false, "404 is not definitive");
assert(isDefinitiveAuthFailure(new Error("network")) === false, "generic error not definitive");
assert(isDefinitiveAuthFailure(null) === false, "null not definitive");

console.log("isDefinitiveAuthFailure.selfcheck: ok");
