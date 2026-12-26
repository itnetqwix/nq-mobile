/**
 * The server records the new file name when it hands out the upload URL, so a failed upload has to
 * put the old one back.
 */
const mockPut = jest.fn();
const mockMe = jest.fn();
jest.mock("../../../api/client", () => ({ apiClient: { put: (...a: unknown[]) => mockPut(...a) } }));
jest.mock("../api/authApi", () => ({
  getCurrentUser: () => mockMe(),
  resolveAccountType: (u: { account_type: string }) => u.account_type,
}));

import { sendProfilePhoto } from "../lib/sendProfilePhoto";

const mockFetch = jest.fn();
const blob = { size: 10 } as Blob;
const send = () => sendProfilePhoto(blob, "image/jpeg");
const restores = () => mockPut.mock.calls.filter(([url]) => String(url).endsWith("/profile"));

beforeAll(() => {
  globalThis.fetch = mockFetch as never;
});
beforeEach(() => {
  mockPut.mockReset().mockResolvedValue({ data: { url: "https://store.invalid/put" } });
  mockMe.mockReset().mockResolvedValue({ account_type: "Trainee", profile_picture: "old.jpg" });
  mockFetch.mockReset().mockResolvedValue({ ok: true, status: 200 });
});

it("leaves the new photo in place when the upload arrives", async () => {
  await send();
  expect(mockPut).toHaveBeenCalledWith("/common/update-profile-picture", {
    fileType: "image/jpeg",
    fileSizeBytes: 10,
  });
  expect(restores()).toHaveLength(0);
});

it("puts the old photo back when storage refuses the upload, and still reports the failure", async () => {
  mockFetch.mockResolvedValue({ ok: false, status: 403 });
  await expect(send()).rejects.toThrow("403");
  expect(restores()).toEqual([["/trainee/profile", { profile_picture: "old.jpg" }]]);
});

it("clears the name again for an Expert who had no photo", async () => {
  mockMe.mockResolvedValue({ account_type: "Trainer" });
  mockFetch.mockRejectedValue(new Error("Network request failed"));
  await expect(send()).rejects.toThrow("Network request failed");
  expect(restores()).toEqual([["/trainer/profile", { profile_picture: null }]]);
});

it("reports the upload failure even if putting the old photo back fails too", async () => {
  mockFetch.mockResolvedValue({ ok: false, status: 500 });
  mockPut.mockImplementation(async (url: string) => {
    if (url.endsWith("/profile")) throw new Error("403 restricted");
    return { data: { url: "https://store.invalid/put" } };
  });
  await expect(send()).rejects.toThrow("upload failed (500)");
});

it("does not guess at the old photo when the account cannot be read", async () => {
  mockMe.mockRejectedValue(new Error("offline"));
  mockFetch.mockResolvedValue({ ok: false, status: 500 });
  await expect(send()).rejects.toThrow("500");
  expect(restores()).toHaveLength(0);
});
