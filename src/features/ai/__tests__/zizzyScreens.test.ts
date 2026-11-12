import {
  isLiveZizzyScreen,
  resolveZizzyScreen,
  suggestionKeysFor,
  walkRouteChain,
  ZIZZY_PLACES,
} from "../zizzyScreens";

describe("resolveZizzyScreen", () => {
  it("maps Meeting to live-lesson, or lobby when not joined", () => {
    expect(resolveZizzyScreen({ name: "NativeMeeting" }, ["Meeting"])).toBe("live-lesson");
    expect(ZIZZY_PLACES["live-lesson"].show).toBe(false);
    expect(
      resolveZizzyScreen({ name: "PrecallLobby" }, ["Meeting"], { meetingJoined: false })
    ).toBe("live-lobby");
  });

  it("hides Capture and follows tab + shell surfaces", () => {
    expect(resolveZizzyScreen({ name: "Capture" }, ["Main", "Tabs"])).toBe("capture");
    expect(ZIZZY_PLACES.capture.show).toBe(false);
    expect(resolveZizzyScreen({ name: "Schedule" }, ["Main", "Tabs"])).toBe("schedule");
    expect(
      resolveZizzyScreen({ name: "ShellSurface", params: { surfaceId: "wallet" } }, ["Home"])
    ).toBe("wallet");
    expect(
      resolveZizzyScreen({ name: "ShellSurface", params: { surfaceId: "clips" } }, ["Home"])
    ).toBe("clips");
    expect(
      resolveZizzyScreen(
        { name: "DashboardFeature", params: { featureId: "upcoming-sessions" } },
        ["Home"]
      )
    ).toBe("sessions");
  });

  it("uses threadOpen for chats", () => {
    expect(resolveZizzyScreen({ name: "Chats" }, ["Tabs"])).toBe("chats");
    expect(resolveZizzyScreen({ name: "Chats" }, ["Tabs"], { threadOpen: true })).toBe(
      "chat-thread"
    );
  });
});

describe("walkRouteChain", () => {
  it("returns the focused leaf", () => {
    const { leaf, ancestorNames } = walkRouteChain({
      index: 0,
      routes: [
        {
          name: "Main",
          state: {
            index: 0,
            routes: [
              {
                name: "Tabs",
                state: {
                  index: 0,
                  routes: [{ name: "Home", state: { index: 0, routes: [{ name: "DashboardHome" }] } }],
                },
              },
            ],
          },
        },
      ],
    });
    expect(leaf.name).toBe("DashboardHome");
    expect(ancestorNames).toEqual(["Main", "Tabs", "Home"]);
  });
});

describe("suggestionKeysFor", () => {
  it("overlays live-lesson chips and keeps locker on role chips", () => {
    expect(suggestionKeysFor("live-lesson", true)[0]).toBe("ai.suggest.takeScreenshot");
    expect(suggestionKeysFor("locker", false)[0]).toBe("ai.suggest.bookExpert");
  });

  it("overlays friends / clips / chats how-to chips", () => {
    expect(suggestionKeysFor("friends", false)[0]).toBe("ai.suggest.uploadForFriend");
    expect(suggestionKeysFor("clips", true)).toContain("ai.suggest.downloadVideo");
    expect(suggestionKeysFor("chats", false)[0]).toBe("ai.suggest.deleteChat");
  });
});

describe("isLiveZizzyScreen", () => {
  it("is true only for lobby and lesson", () => {
    expect(isLiveZizzyScreen("live-lesson")).toBe(true);
    expect(isLiveZizzyScreen("wallet")).toBe(false);
  });
});
