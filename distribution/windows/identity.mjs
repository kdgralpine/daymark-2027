// This identity never leaves the installed app. There is no web listener for
// the planner API, and the desktop protocol never accepts an account header.
export async function getChatGPTUser() {
  return { userId: "windows" };
}
