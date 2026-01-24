

/**
 * Canvas MCP Code Execution API - Main Entry Point
 *
 * This API enables token-efficient bulk operations by running code
 * locally in the execution environment rather than loading all data
 * into Claude's context.
 *
 * Token savings example:
 * - Traditional: 90 submissions × 15K tokens = 1.35M tokens
 * - Code execution: ~3.5K tokens (99.7% savings!)
 *
 * @example
 * ```typescript
 * import { bulkGrade, listCourses } from 'canvas-mcp/code_api';
 *
 * // Discover available tools
 * // Use search_canvas_tools MCP tool
 *
 * // Perform bulk grading
 * await bulkGrade({
 *   courseIdentifier: "60366",
 *   assignmentId: "123",
 *   gradingFunction: (submission) => {
 *     // This runs locally - no token cost!
 *     return analyzeSubmission(submission);
 *   }
 * });
 * ```
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createRequire } from 'module';
import dotenv from "dotenv"; 

// 1. Load environment variables from .env file
dotenv.config();

// 2. Fix for PDF Library (CommonJS vs ESM compatibility)
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');

// 3. Security Check: Fail fast if keys are missing
if (!process.env.CANVAS_API_TOKEN || !process.env.CANVAS_API_URL) {
  console.error("Error: CANVAS_API_TOKEN or CANVAS_API_URL is missing from .env file.");
  process.exit(1);
}

// Export existing modules
export * from './canvas/index.js';
export * from './client.js';

// --- MAIN SERVER ENGINE ---
async function main() {
  const server = new McpServer({
    name: "Canvas MCP",
    version: "1.0.0"
  });

  // --- TOOL 1: LIST COURSES ---
  server.tool(
    "canvas_list_courses",
    "List the first 10 courses for the current user",
    {}, 
    async () => {
      const token = process.env.CANVAS_API_TOKEN;
      const url = process.env.CANVAS_API_URL;
      
      const response = await fetch(`${url}/api/v1/courses?per_page=10`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      
      if (!response.ok) return { content: [{ type: "text", text: `Error: ${response.statusText}` }] };

      const data = await response.json();
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  // --- TOOL 2: LIST ASSIGNMENTS ---
  server.tool(
    "canvas_list_assignments",
    "List assignments for a specific course",
    { course_id: z.string() }, 
    async ({ course_id }) => {
      const token = process.env.CANVAS_API_TOKEN;
      const url = process.env.CANVAS_API_URL;
      
      const response = await fetch(`${url}/api/v1/courses/${course_id}/assignments`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      
      if (!response.ok) return { content: [{ type: "text", text: `Error: ${response.statusText}` }] };

      const data = await response.json();
      // Map to a cleaner format for the AI
      const simpleList = (data as any).map((a: any) => ({ 
        name: a.name, 
        due_at: a.due_at, 
        id: a.id 
      }));
      
      return { content: [{ type: "text", text: JSON.stringify(simpleList, null, 2) }] };
    }
  );

  // --- TOOL 3: GET GRADES ---
  server.tool(
    "canvas_get_grades",
    "Get your current grade and score for a specific course",
    { course_id: z.string() },
    async ({ course_id }) => {
      const token = process.env.CANVAS_API_TOKEN;
      const url = process.env.CANVAS_API_URL;
      
      const response = await fetch(`${url}/api/v1/courses/${course_id}/enrollments?user_id=self`, {
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (!response.ok) return { content: [{ type: "text", text: `Error: ${response.statusText}` }] };

      const data = await response.json();
      const grades = (data as any).map((e: any) => ({
        type: e.type,
        current_score: e.grades?.current_score,
        current_grade: e.grades?.current_grade
      }));

      return { content: [{ type: "text", text: JSON.stringify(grades, null, 2) }] };
    }
  );

  // --- TOOL 4: LIST FILES ---
  server.tool(
    "canvas_list_files",
    "List files uploaded to a specific course",
    { course_id: z.string() },
    async ({ course_id }) => {
      const token = process.env.CANVAS_API_TOKEN;
      const url = process.env.CANVAS_API_URL;
      
      const response = await fetch(`${url}/api/v1/courses/${course_id}/files`, {
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (!response.ok) return { content: [{ type: "text", text: `Error: ${response.statusText}` }] };

      const data = await response.json();
      const files = (data as any).map((f: any) => ({
        filename: f.display_name,
        size_bytes: f.size,
        url: f.url
      }));

      return { content: [{ type: "text", text: JSON.stringify(files, null, 2) }] };
    }
  );
  
  // --- TOOL 5: READ FILE (PDF & Text) ---
  server.tool(
    "canvas_read_file",
    "Download and read the content of a file (Supports PDF and Text)",
    { file_url: z.string().describe("The 'url' property returned from canvas_list_files") },
    async ({ file_url }) => {
      const token = process.env.CANVAS_API_TOKEN;
      console.error(`Downloading file from: ${file_url}...`);
      
      const response = await fetch(file_url, {
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (!response.ok) return { content: [{ type: "text", text: `Error: ${response.statusText}` }] };

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      try {
        // Try parsing as PDF first
        const data = await pdfParse(buffer);
        const cleanText = data.text.trim().slice(0, 15000); // Limit context size
        return { content: [{ type: "text", text: cleanText }] };
      } catch (pdfError) {
        // Fallback to plain text if it's not a PDF
        const text = buffer.toString('utf-8');
        return { content: [{ type: "text", text: text.slice(0, 15000) }] };
      }
    }
  );

  // 4. Connect to Transport
  const transport = new StdioServerTransport();
  await server.connect(transport);
  
  console.error("Canvas MCP Server running on stdio...");
}

// Start Engine
main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});