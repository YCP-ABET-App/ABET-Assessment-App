import { defineStore } from "pinia";
import { ref, computed } from "vue";
import api from "@/api";
import router from "@/router";
import { UserRole } from '@/types/user'

export interface User {
  id: number;
  email: string;
  firstName?: string;
  lastName?: string;
  admin: "ADMIN" | "INSTRUCTOR" | null;
  role?: UserRole;
  currentProgramId?: number | null;
  hasCourses?: boolean;
  hasSection?: boolean;
}

export interface ProgramAccess {
  programId: number;
  isAdmin: boolean;
  admin: "ADMIN" | "INSTRUCTOR";
}

type Theme = 'light' | 'dark'
export const useUserStore = defineStore('user', () => {
  // -------------------------
  // STATE
  // -------------------------
  const user = ref<User | null>(null);
  const authToken = ref<string | null>(null);
  const programs = ref<ProgramAccess[]>([]);
  const currentProgramId = ref<number | null>(null);
  const currentSemesterId = ref<number | null>(null);

  const isLoading = ref(false);
  const error = ref<string | null>(null);

  // -------------------------
  // THEME STATE
  // -------------------------
  const theme = ref<Theme>(
    (localStorage.getItem('theme') as Theme) || 'dark'
  )

  function applyThemeToDocument(mode: Theme) {
    document.documentElement.setAttribute('data-theme', mode)
  }

  function setTheme(newTheme: Theme) {
    theme.value = newTheme
    localStorage.setItem('theme', newTheme)
    applyThemeToDocument(newTheme)
  }


  // -------------------------
  // GETTERS
  // -------------------------
  const isLoggedIn = computed(() => !!authToken.value && !!user.value);
  const isAdmin = computed(() => user.value?.admin?.toUpperCase() === "ADMIN");
  const isInstructor = computed(() => {
    if (user.value?.role === UserRole.OBSERVER) return false;
    const admin = user.value?.admin?.toUpperCase();
    return user.value?.hasCourses === true || admin === "INSTRUCTOR" || admin === "ADMIN";
  });

  const isObserver = computed(() => user.value?.role === UserRole.OBSERVER);
  const isSuper = computed(() => user.value?.role === UserRole.SUPER);
  /** Observers may view admin dashboards/courses but cannot mutate data */
  const canViewAdmin = computed(() => isAdmin.value || isObserver.value || isSuper.value);
  const canWrite = computed(() => isLoggedIn.value && !isObserver.value);

  const userId = computed(() => user.value?.id ?? 0);

  const userFullName = computed(() => {
    if (!user.value) return "";
    if (user.value.firstName && user.value.lastName) {
      return `${user.value.firstName} ${user.value.lastName}`;
    }
    return user.value.email;
  });

  // -------------------------
  // ACTION: LOGIN
  // -------------------------
  async function login(email: string, password: string) {
    error.value = null;
    isLoading.value = true;

    try {
      const { data } = await api.post("/users/login", { email, password });

      user.value = {
        ...data.user,
        hasCourses: data.hasCourses
      };
      authToken.value = data.authToken;
      programs.value = data.programs ?? [];
      currentProgramId.value = data.user.currentProgramId ?? null;

      // Persist to storage
      localStorage.setItem("authToken", data.authToken);
      localStorage.setItem("currentUser", JSON.stringify(user.value));
      localStorage.setItem("programs", JSON.stringify(programs.value));
      if (currentProgramId.value != null) {
        localStorage.setItem("currentProgramId", String(currentProgramId.value));
      } else {
        localStorage.removeItem("currentProgramId");
      }

      return data;
    } catch (err: any) {
      error.value = err?.response?.data?.message || "Login failed";
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  // -------------------------
  // ACTION: SIGNUP
  // -------------------------
  async function signup(userData: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  }) {
    isLoading.value = true;
    error.value = null;

    try {
      const { data } = await api.post("/users/signup", userData);

      user.value = data.user;
      authToken.value = data.authToken;
      currentProgramId.value = data.user.currentProgramId ?? null;

      localStorage.setItem("authToken", data.authToken);
      localStorage.setItem("currentUser", JSON.stringify(data.user));

      return data;
    } catch (err: any) {
      error.value = err?.response?.data?.message || "Signup failed";
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  // -------------------------
  // ACTION: SWITCH PROGRAM
  // -------------------------
  async function switchProgram(programId: number) {
    if (!authToken.value) return;

    // Observers switch program locally (read-only; no membership / JWT rewrite)
    if (isObserver.value) {
      currentProgramId.value = programId;
      if (user.value) {
        user.value.currentProgramId = programId;
        localStorage.setItem("currentUser", JSON.stringify(user.value));
      }
      localStorage.setItem("currentProgramId", String(programId));
      localStorage.removeItem("currentSemesterId");
      currentSemesterId.value = null;
      return;
    }

    try {
      const { data } = await api.post("/users/switch-program", { programId });

      authToken.value = data.token
      currentProgramId.value = data.programId
      if (user.value) {
        user.value.admin = data.admin
      }
      // Reset semester
      localStorage.removeItem("currentSemesterId");

      // Persist changes
      localStorage.setItem('authToken', data.token)
      localStorage.setItem('currentProgramId', String(data.programId))
      if (user.value) {
        localStorage.setItem('currentUser', JSON.stringify(user.value))
      }
    } catch (err) {
      console.error("Error switching program:", err);
      throw err;
    }
  }

  // -------------------------
  // LOAD FROM LOCALSTORAGE
  // -------------------------
  function loadFromStorage() {
    const token = localStorage.getItem("authToken");
    const storedUser = localStorage.getItem("currentUser");
    const storedPrograms = localStorage.getItem("programs");
    const storedPid = localStorage.getItem("currentProgramId");
    const storedSemesterId = localStorage.getItem("currentSemesterId");

    if (token) authToken.value = token;
    if (storedUser) user.value = JSON.parse(storedUser);
    if (storedPrograms) programs.value = JSON.parse(storedPrograms);
    if (storedPid && storedPid !== "null" && storedPid !== "undefined") {
      currentProgramId.value = Number(storedPid);
    } else {
      currentProgramId.value = null;
    }
    if (storedSemesterId) currentSemesterId.value = Number(storedSemesterId);
  }

  // -------------------------
  // ACTION: SAVE TO STORAGE
  // -------------------------
  function saveToStorage() {
    if (authToken.value) {
      localStorage.setItem("authToken", authToken.value);
    }

    if (user.value) {
      localStorage.setItem("currentUser", JSON.stringify(user.value));
    }

    if (programs.value) {
      localStorage.setItem("programs", JSON.stringify(programs.value));
    }

    if (currentProgramId.value !== null) {
      localStorage.setItem("currentProgramId", String(currentProgramId.value));
    }

    if (currentSemesterId.value !== null) {
      localStorage.setItem("currentSemesterId", String(currentSemesterId.value));
    }


    if (theme.value) {
      localStorage.setItem('theme', theme.value)
    }
  }

  // -------------------------
  // ACTION: LOGOUT
  // -------------------------
  function logout() {
    user.value = null;
    authToken.value = null;
    programs.value = [];
    currentProgramId.value = null;
    error.value = null;
    currentSemesterId.value = null;

    localStorage.clear();

    router.push("/login");
  }

  // -------------------------
  // ACTION: SECTION ACCESS
  // -------------------------
  async function canAccessSection(sectionId: number): Promise<boolean> {
    if (!sectionId || !userId.value) return false;

    // Observers may browse section pages read-only
    if (isObserver.value) return true;

    try {
      const { data: sectionUserRes } = await api.get("/section-user", {
        params: { sectionId, userId: userId.value },
      });
      if ((sectionUserRes.data ?? []).length > 0) {
        return true;
      }

      const { data: sectionProgramRes } = await api.get("/section-program", {
        params: { sectionId },
      });
      const sectionPrograms = sectionProgramRes.data ?? [];
      const adminProgramIds = new Set(
        programs.value.filter((p) => p.isAdmin).map((p) => p.programId)
      );

      return sectionPrograms.some((sp: { programId: number }) =>
        adminProgramIds.has(sp.programId)
      );
    } catch (err) {
      console.error("Error checking section access:", err);
      return false;
    }
  }

  return {
    // State
    user,
    authToken,
    programs,
    currentProgramId,
    currentSemesterId,
    isLoading,
    error,
    theme,

    // Getters
    isLoggedIn,
    isAdmin,
    isInstructor,
    isObserver,
    isSuper,
    canViewAdmin,
    canWrite,
    userId,
    userFullName,

    // Actions
    login,
    signup,
    logout,
    switchProgram,
    loadFromStorage,
    saveToStorage,
    setTheme,
    applyThemeToDocument,
    canAccessSection,
  };
});
