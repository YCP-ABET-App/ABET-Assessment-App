<script lang="ts" setup>
import { computed } from "vue";
import { storeToRefs } from "pinia";
import { useUserStore } from "@/stores/user-store";
import AdminDashboard from "@/components/AdminDashboard.vue";
import InstructorDashboard from "@/components/InstructorDashboard.vue";

// Get user store values
const userStore = useUserStore();
const {
  isLoggedIn,
  isAdmin,
  isInstructor,
  isObserver,
  canViewAdmin,
  currentProgramId,
  currentSemesterId
} = storeToRefs(userStore);

// These are now reactive refs from the store that GlobalSelectors updates
const hasRequiredSelections = computed(() => {
  return currentProgramId.value !== null && currentSemesterId.value !== null;
});
</script>

<template>
  <div class="homepage">
    <!-- Not logged in -->
    <div v-if="!isLoggedIn" id="log-in-popup">
      Log in to view course information
    </div>

    <!-- Logged in -->
    <div v-else id="dashboards">
      <!-- Instructor Dashboard -->
      <template v-if="isInstructor && hasRequiredSelections">
        <InstructorDashboard
          :program-id="currentProgramId"
          :semester-id="currentSemesterId"
        />
      </template>

      <hr v-if="isAdmin && isInstructor && hasRequiredSelections" class="section-divider" />

      <!-- Admin / observer dashboard -->
      <template v-if="canViewAdmin && !isInstructor && hasRequiredSelections">
        <div v-if="isObserver" class="observer-banner">
          <h2>Observer mode (read-only)</h2>
          <p>You can browse all programs and courses. Changes are disabled.</p>
        </div>
        <AdminDashboard />
      </template>

      <!-- No selections yet -->
      <template v-if="!hasRequiredSelections && canViewAdmin">
        <div class="loading-screen">
          <p>Please select a program and semester from the dropdowns above.</p>
        </div>
      </template>
    </div>

    <!-- No dashboard roles -->
    <template v-if="isLoggedIn && !isAdmin && !isInstructor && !isObserver">
      <h2>You are logged in, but your account has no dashboard privileges.</h2>
    </template>
  </div>
</template>

<style scoped>
.homepage {
  padding: 2rem;
}

#log-in-popup {
  text-align: center;
  padding: 2rem;
  font-size: 1.2rem;
  color: var(--color-text-secondary);
}

.loading-screen {
  text-align: center;
  padding: 2rem;
  color: var(--color-text-secondary);
}

.observer-banner {
  text-align: center;
  padding: 1.5rem 1rem 2rem;
  color: var(--color-text-secondary);
}

.observer-banner h2 {
  margin-bottom: 0.5rem;
  color: var(--color-text-primary);
}

.section-divider {
  margin: 2rem 0;
  border: none;
  border-top: 1px solid var(--color-border-dark);
}

#dashboards h1, #dashboards h2 {
  margin-bottom: 1.5rem;
}
</style>
