import { useState, useEffect, useCallback } from "react";
import { AuthContext } from "./AuthContext";
import { api } from "@/lib/api";

// Keeps the logged-in user + access token for the whole app (useAuth()).
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [loading, setLoading] = useState(true); // true until the first session check ends

  // Keep access tokens in memory. The HttpOnly refresh cookie restores them.
  const setSession = useCallback((nextUser = null, token = null) => {
    setUser(nextUser);
    setAccessToken(token);
  }, []);

  // On first load, restore the session from the HttpOnly refresh cookie.
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const data = await api("/auth/refresh", { method: "POST" });
        if (!data?.accessToken || !data?.user) throw new Error("Invalid refresh response");
        if (mounted) setSession(data.user, data.accessToken);
      } catch {
        if (mounted) setSession(); // not logged in
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [setSession]);

  // Called by the login/register pages after a successful response.
  const login = useCallback(
    (userData, token) => (userData && token ? setSession(userData, token) : setSession()),
    [setSession]
  );

  // Tell the server to revoke the refresh token, but clear local state either way.
  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // ignore: we still clear the local session below
    }
    setSession();
  }, [setSession]);

  const deleteAccount = useCallback(
    async (password) => {
      if (!accessToken) throw new Error("You are not authenticated.");
      await api("/auth/me", { method: "DELETE", accessToken, body: { password } });
      setSession();
    },
    [accessToken, setSession]
  );

  // Merge profile edits into the user without refetching.
  const updateUser = useCallback((partial) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, accessToken, loading, login, logout, deleteAccount, updateUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}
