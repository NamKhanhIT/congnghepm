// API được proxy bằng route handler tại app/api/[...path]/route.js
// nên không cần rewrite mặc định của Next.js.
export default {
  experimental: {
    agentUpgrade: "security",
  },
};
