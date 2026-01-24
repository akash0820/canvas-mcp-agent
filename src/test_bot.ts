import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import readline from "readline";

async function main() {
  console.log(" Starting Canvas Inspector Bot...");

  // 1. Start the Server Process (The "Engine")
  const transport = new StdioClientTransport({
    command: "node",
    args: ["dist/index.js"], // Points to your built server
  });

  // 2. Connect the Client (The "User")
  const client = new Client(
    { name: "test-bot", version: "1.0.0" },
    { capabilities: {} }
  );

  await client.connect(transport);
  console.log("✅ Connected to Canvas MCP Server!");

  // 3. Setup User Input
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  // Helper to ask questions
  const ask = (query: string) => new Promise<string>((resolve) => rl.question(query, resolve));

  try {
    // --- STEP A: LIST COURSES ---
    console.log("\n📚 Fetching your courses...");
    const coursesResult = await client.callTool({
      name: "canvas_list_courses",
      arguments: {},
    });

    // Parse and show courses
    const coursesData = JSON.parse((coursesResult.content[0] as any).text);
    console.table(coursesData.map((c: any) => ({ 
      ID: c.id, 
      Name: c.name, 
      Code: c.course_code 
    })));

    // --- STEP B: SELECT A COURSE ---
    const courseId = await ask("\n🔎 Enter the COURSE ID you want to inspect: ");
    
    if (!courseId) {
        console.log("No ID entered. Exiting.");
        process.exit(0);
    }

    console.log(`\n--- INSPECTING COURSE: ${courseId} ---`);

    // --- STEP C: FETCH EVERYTHING ---
    
    // 1. Files (The new feature!)
    console.log(`\n📂 Fetching Files...`);
    try {
        const files = await client.callTool({
            name: "canvas_list_files",
            arguments: { course_id: courseId }
        });
        const fileData = JSON.parse((files.content[0] as any).text);
        if (fileData.length === 0) console.log("   (No files found)");
        else console.table(fileData);
    } catch (e) { console.error("   Error fetching files."); }

    // 2. Assignments
    console.log(`\n📝 Fetching Assignments...`);
    try {
        const assigns = await client.callTool({
            name: "canvas_list_assignments",
            arguments: { course_id: courseId }
        });
        const assignData = JSON.parse((assigns.content[0] as any).text);
        if (assignData.length === 0) console.log("   (No assignments found)");
        else console.table(assignData);
    } catch (e) { console.error("   Error fetching assignments."); }

    // 3. Grades
    console.log(`\n🎓 Fetching Grades...`);
    try {
        const grades = await client.callTool({
            name: "canvas_get_grades",
            arguments: { course_id: courseId }
        });
        const gradeData = JSON.parse((grades.content[0] as any).text);
        console.table(gradeData);
    } catch (e) { console.error("   Error fetching grades."); }

  } catch (error) {
    console.error("❌ Error:", error);
  } finally {
    rl.close();
    process.exit(0);
  }
}

main();