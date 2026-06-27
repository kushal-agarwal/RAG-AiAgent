import React from "react";

export default function LoginPage() {
  return (
    <div className="login-container">
      <h2>Log in to RAG Lab</h2>
      <form>
        <input type="email" placeholder="Email" required />
        <input type="password" placeholder="Password" required />
        <button type="submit">Access Workspace</button>
      </form>
    </div>
  );
}
