import { createRootRoute, createRoute, createRouter, Outlet } from "@tanstack/react-router";
import type { JSX } from "react";
import { BoardPage } from "@/boards/board-page";
import { HomePage } from "@/home/home-page";

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => <p className="p-6 text-muted-foreground">Page not found.</p>,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomePage,
});

const boardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/boards/$boardId",
  component: BoardRoute,
});

function BoardRoute(): JSX.Element {
  const { boardId } = boardRoute.useParams();
  return <BoardPage boardId={boardId} view="kanban" />;
}

const boardTreeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/boards/$boardId/tree",
  component: BoardTreeRoute,
});

function BoardTreeRoute(): JSX.Element {
  const { boardId } = boardTreeRoute.useParams();
  return <BoardPage boardId={boardId} view="tree" />;
}

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, boardRoute, boardTreeRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
