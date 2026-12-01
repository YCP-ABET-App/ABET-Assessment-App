import axios from "axios";

const api = axios.create({
  baseURL: "/api", // Spring Boot backend
});

const MUTATING_METHODS = new Set(["post", "put", "patch", "delete"]);

// Attach JWT token automatically; block mutating calls for observers
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("authToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const method = (config.method || "get").toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    try {
      const stored = localStorage.getItem("currentUser");
      const user = stored ? JSON.parse(stored) : null;
      if (user?.role === "OBSERVER") {
        return Promise.reject(
          new Error("Observers have read-only access and cannot modify data.")
        );
      }
    } catch {
      // ignore parse errors and let the request proceed
    }
  }

  return config;
});

export default api;
