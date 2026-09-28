jest.mock("../../home/api/homeApi", () => ({ fetchSessionDetail: jest.fn() }));

import { fetchSessionDetail } from "../../home/api/homeApi";
import {
  confirmViewerRated,
  hasShownSessionRating,
} from "../postSessionRatingStore";
import { hasViewerRated } from "../../../lib/sessions/sessionRatingUtils";

const fetchMock = fetchSessionDetail as jest.Mock;

describe("confirmViewerRated", () => {
  beforeEach(() => fetchMock.mockReset());

  it("trusts the DB review and backfills the device flag", async () => {
    fetchMock.mockResolvedValue({
      session: { ratings: { trainee: { sessionRating: 5 } } },
    });
    expect(await confirmViewerRated("s-rated", false)).toBe(true);
    expect(await hasShownSessionRating("s-rated")).toBe(true);
    expect(await confirmViewerRated("s-rated", false)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns false when the viewer's side is unrated", async () => {
    fetchMock.mockResolvedValue({
      session: { ratings: { trainer: { sessionRating: 4 } } },
    });
    expect(await confirmViewerRated("s-other-side", false)).toBe(false);
  });

  it("returns unknown on network failure and retries next time", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await confirmViewerRated("s-offline", false)).toBe("unknown");
    fetchMock.mockResolvedValueOnce({
      session: { ratings: { trainee: { sessionRating: 3 } } },
    });
    expect(await confirmViewerRated("s-offline", false)).toBe(true);
  });

  it("counts a 0 rating as submitted", () => {
    expect(
      hasViewerRated({ ratings: { trainee: { sessionRating: 0 } } }, false)
    ).toBe(true);
  });
});
