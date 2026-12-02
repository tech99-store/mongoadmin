import { handleMcp } from "@/mcp/server";

export const dynamic = "force-dynamic";

/** MCP endpoint for Claude, ChatGPT, Cursor, VS Code. See src/mcp/README.md. */
export const POST = (req: Request) => handleMcp(req);
export const GET = (req: Request) => handleMcp(req);
export const DELETE = (req: Request) => handleMcp(req);
