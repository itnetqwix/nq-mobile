import {
  homeStackFromTabState,
  homeStackIndexFromTabState,
  homeTabShouldReturnToDashboard,
} from "../homeTabStackState";

describe("homeStackIndexFromTabState", () => {
  it("returns nested index when Home tab has a pushed screen", () => {
    const state = {
      index: 0,
      routes: [
        {
          name: "Home",
          state: {
            index: 2,
            routes: [{ name: "DashboardHome" }, { name: "ShellSurface" }, { name: "BlogPost" }],
          },
        },
      ],
    };
    expect(homeStackIndexFromTabState(state as never)).toBe(2);
    expect(homeTabShouldReturnToDashboard(state as never)).toBe(true);
  });

  it("still sees a nested Home stack when another tab is focused", () => {
    const state = {
      index: 1,
      routes: [
        {
          name: "Home",
          state: { index: 2, routes: [{ name: "DashboardHome" }, { name: "ShellSurface" }] },
        },
        { name: "Schedule" },
      ],
    };
    expect(homeStackFromTabState(state as never)?.index).toBe(2);
    expect(homeStackIndexFromTabState(state as never)).toBe(2);
    expect(homeTabShouldReturnToDashboard(state as never)).toBe(true);
  });

  it("treats a post-lesson Game Plans root as needing the dashboard", () => {
    const state = {
      index: 0,
      routes: [
        {
          name: "Home",
          state: {
            index: 0,
            routes: [{ name: "ShellSurface" }],
          },
        },
      ],
    };
    expect(homeStackIndexFromTabState(state as never)).toBe(0);
    expect(homeTabShouldReturnToDashboard(state as never)).toBe(true);
  });

  it("detects Game Plans root while Sessions tab is focused", () => {
    const state = {
      index: 1,
      routes: [
        {
          name: "Home",
          state: {
            key: "home-stack",
            index: 0,
            routes: [{ name: "ShellSurface" }],
          },
        },
        { name: "Schedule" },
      ],
    };
    expect(homeTabShouldReturnToDashboard(state as never)).toBe(true);
  });

  it("returns 0 at dashboard root", () => {
    const state = {
      index: 0,
      routes: [
        {
          name: "Home",
          state: { index: 0, routes: [{ name: "DashboardHome" }] },
        },
      ],
    };
    expect(homeStackIndexFromTabState(state as never)).toBe(0);
    expect(homeTabShouldReturnToDashboard(state as never)).toBe(false);
  });
});
