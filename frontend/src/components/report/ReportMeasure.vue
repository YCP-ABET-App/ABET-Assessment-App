<template>
  <div class="measure-item">

    <!-- MAIN LINE -->
    <div class="measure-main">
      <router-link v-if="measure.measureId" :to="{ name: 'FCAR', params: { measure_id: measure.measureId } }" class="fcar-link">
        <span class="measure-description">{{ measure.description }}</span>
      </router-link>

      <div class="measure-status-group">
        <span class="measure-status" :class="statusClass">
          {{ status }}
        </span>
        <span class="measure-percentage">
          ({{ metPercentage }}%)
        </span>
      </div>
    </div>

    <!-- NOTE -->
    <div v-if="measure.note" class="measure-note">
      {{ measure.note }}
    </div>

    <div class="measure-stats">
      <div class="stat-block">
        <strong>Exceeded:</strong>
        <span>{{ local.studentsExceeded }}</span>
      </div>
      <div class="stat-block">
        <strong>Met:</strong>
        <span>{{ local.studentsMet }}</span>
      </div>
      <div class="stat-block">
        <strong>Below:</strong>
        <span>{{ local.studentsBelow }}</span>
      </div>
    </div>

    <div v-if="editable" class="measure-note recommended-block">
      <strong>Recommended Action:</strong>
      <textarea
        v-model="local.recommendedAction"
        class="action-input"
        rows="3"
        placeholder="Add a recommended action"
        @input="emitUpdate"
      />
    </div>
    <div
      v-else-if="measure.recommendedAction && String(measure.recommendedAction).trim()"
      class="measure-note recommended-block"
    >
      <strong>Recommended Action:</strong><br />
      {{ measure.recommendedAction }}
    </div>

  </div>
</template>


<script setup lang="ts">
import { reactive, watch, computed } from "vue";

const props = defineProps<{
  measure: any;
  editable: boolean;
}>();

const emit = defineEmits(["update:measure"]);

const local = reactive({
  studentsExceeded: props.measure.studentsExceeded ?? props.measure.exceeded ?? 0,
  studentsMet: props.measure.studentsMet ?? props.measure.met ?? 0,
  studentsBelow: props.measure.studentsBelow ?? props.measure.below ?? 0,
  recommendedAction: props.measure.recommendedAction ?? ''
});


watch(
  () => props.measure,
  (newVal) => {
    local.studentsExceeded = newVal.studentsExceeded ?? newVal.exceeded ?? 0;
    local.studentsMet = newVal.studentsMet ?? newVal.met ?? 0;
    local.studentsBelow = newVal.studentsBelow ?? newVal.below ?? 0;
    local.recommendedAction = newVal.recommendedAction ?? '';
  },
  { deep: true }
);

function normalizeCount(value: unknown): number {
  const number = Number(value);

  if (!Number.isFinite(number)) return 0;

  return Math.max(0, number);
}

const metPercentage = computed(() => {
  const exceeded = normalizeCount(local.studentsExceeded);
  const met = normalizeCount(local.studentsMet);
  const below = normalizeCount(local.studentsBelow);

  const total = exceeded + met + below;

  if (total === 0) return 0;

  return Math.round(((exceeded + met) / total) * 100);
});


const status = computed(() => {
  const percentage = metPercentage.value;

  if (percentage >= 85) return "Met comfortably";
  if (percentage >= 70) return "Met";
  if (percentage >= 60) return "Barely not met";

  return "Not met";
});


const statusClass = computed(() => ({
  "status-met-comfortably": status.value === "Met comfortably",
  "status-met": status.value === "Met",
  "status-barely-not-met": status.value === "Barely not met",
  "status-not-met": status.value === "Not met"
}));


function emitUpdate() {
  local.studentsExceeded = normalizeCount(local.studentsExceeded);
  local.studentsMet = normalizeCount(local.studentsMet);
  local.studentsBelow = normalizeCount(local.studentsBelow);

  emit("update:measure", {
    ...props.measure,
    recommendedAction: local.recommendedAction
  });
}
</script>


<style scoped>
.measure-item {
  background: var(--color-bg-secondary);
  border-radius: .375rem;
  padding: .75rem;
}

.measure-main {
  font-size: .9rem;
  display: flex;
  justify-content: space-between;
}

.measure-status-group {
  display: flex;
  gap: .25rem;
  align-items: center;
}

.measure-stats {
  margin-top: .75rem;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: .75rem;
  font-size: .85rem;
}

.stat-block {
  background: var(--color-bg-tertiary);
  padding: .5rem;
  border-radius: .25rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.edit-input {
  width: 60px;
  padding: .35rem;
  border: 1px solid var(--color-border-light);
  border-radius: .25rem;
}

.measure-note {
  margin-top: .5rem;
  padding: .5rem;
  background: var(--color-bg-tertiary);
  border-radius: .25rem;
  font-style: italic;
}

.action-input {
  display: block;
  width: 100%;
  margin-top: 0.4rem;
  padding: 0.4rem;
  border: 1px solid var(--color-border-light);
  border-radius: 0.25rem;
  background: var(--color-white);
  color: #111827;
  caret-color: #111827;
  font-family: inherit;
  font-style: normal;
  resize: vertical;
}

.action-input::placeholder {
  color: #6b7280;
}

.fcar-link{
  text-decoration: none;
  color: white;
}

.fcar-link:hover{
  color: green;
}

.status-met-comfortably { color: var(--color-success-dark); }
.status-met            { color: var(--color-info); }
.status-barely-not-met { color: var(--color-warning); }
.status-not-met        { color: var(--color-error); }
</style>
