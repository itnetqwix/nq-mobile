/** The meeting screen must get the lesson it asked for, never another one. */
import { apiClient } from "../../../../api/client";
import { fetchMeetingSession } from "../homeApi";

jest.mock("../../../../api/client", () => ({ apiClient: { get: jest.fn() } }));
jest.mock("../../../../config/apiRoutes", () => ({
  API_ROUTES: { user: { scheduledMeetings: "/user/scheduled-meetings" } },
}));
jest.mock("../../../../lib/http/getApiErrorMessage", () => ({}));
jest.mock("../../../../lib/idempotency", () => ({}));

const ended = { _id: "ended", status: "completed" };
const next = { _id: "next", status: "confirmed" };
const get = apiClient.get as jest.Mock;
const reply = (...data: object[]) => ({ data: { data } });

/** As the API behaves: asked for "upcoming", it ignores `id` and answers with the next lesson. */
const api = async (_url: string, { params }: { params: { id: string; status?: string } }) => {
  if (params.status === "upcoming") return reply(next);
  return reply(
    ...[ended, next].filter(
      (row) => row._id === params.id && (!params.status || row.status === params.status)
    )
  );
};

it("returns the lesson asked for after it has ended, not the next booked one", async () => {
  get.mockImplementation(api);
  await expect(fetchMeetingSession("ended")).resolves.toEqual(ended);
});

it("returns nothing rather than a different lesson", async () => {
  get.mockResolvedValue(reply(next));
  await expect(fetchMeetingSession("ended")).resolves.toBeNull();
});
