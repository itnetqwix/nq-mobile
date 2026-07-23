jest.mock("../../store/store", () => ({
  store: {
    getState: () => ({ auth: { accountType: "Trainee" } }),
  },
}));

import { QueryClient } from "@tanstack/react-query";
import {
  flushScheduledInvalidationsForTests,
  invalidateOnPresenceSocketEvent,
} from "../queryInvalidation";
import { queryKeys } from "../queryKeys";

describe("invalidateOnPresenceSocketEvent (gap-based)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("does not invalidate when online user is already in the cached list", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.presence.bookExpertOnline, [{ _id: "t1" }]);

    invalidateOnPresenceSocketEvent(client, {
      userId: "t1",
      status: "online",
      user: { t1: {} },
    });
    jest.advanceTimersByTime(500);
    flushScheduledInvalidationsForTests(client);

    const q = client.getQueryCache().find({
      queryKey: queryKeys.presence.bookExpertOnline,
    });
    expect(q?.state.isInvalidated).not.toBe(true);
  });

  it("invalidates when a new online user is missing from the list", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.presence.bookExpertOnline, [{ _id: "t1" }]);

    invalidateOnPresenceSocketEvent(client, {
      userId: "t2",
      status: "online",
      user: { t1: {}, t2: {} },
    });
    jest.advanceTimersByTime(500);
    flushScheduledInvalidationsForTests(client);

    const q = client.getQueryCache().find({
      queryKey: queryKeys.presence.bookExpertOnline,
    });
    expect(q?.state.isInvalidated).toBe(true);
  });

  it("skips identical snapshot hashes", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.presence.bookExpertOnline, []);

    const payload = {
      userId: "t9",
      status: "online",
      user: { t9: {} },
    };
    invalidateOnPresenceSocketEvent(client, payload);
    jest.advanceTimersByTime(500);
    flushScheduledInvalidationsForTests(client);

    // Clear invalidation flag by resetting dataUpdatedAt path — re-set data
    client.setQueryData(queryKeys.presence.bookExpertOnline, [{ _id: "t9" }]);
    const q = client.getQueryCache().find({
      queryKey: queryKeys.presence.bookExpertOnline,
    });
    if (q) {
      q.setState({ ...q.state, isInvalidated: false });
    }

    invalidateOnPresenceSocketEvent(client, payload);
    jest.advanceTimersByTime(500);
    flushScheduledInvalidationsForTests(client);

    expect(q?.state.isInvalidated).not.toBe(true);
  });
});
