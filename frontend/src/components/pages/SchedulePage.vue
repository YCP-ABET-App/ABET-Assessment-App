<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router';
import { useScheduleStore } from '@/stores/scheduleStore';
import { useUserStore } from '@/stores/user-store';
import { useToast } from '@/composables/use-toast';
import SoPiMappingTable from '@/components/ui/SoPiMappingTable.vue';
import SixYearScheduleGrid from '@/components/ui/SixYearScheduleGrid.vue';
import CourseOutcomeMatrix from '@/components/ui/CourseOutcomeMatrix.vue';
import AddCourseModal from '@/components/ui/AddCourseModal.vue';
import CourseDetailModal from '@/components/ui/CourseDetailModal.vue';
import RubricModal from '@/components/ui/RubricModal.vue';

const route = useRoute();
const router = useRouter();
const store = useScheduleStore();
const userStore = useUserStore();
const toast = useToast();

const programId = computed(() => Number(route.params.programId));
const saveError = ref('');

function openCourseCatalog() {
  router.push('/course-catalog');
}

// Warn before leaving (course catalog, navbar, back button) with unsaved schedule edits.
onBeforeRouteLeave(() => {
  if (!userStore.canWrite) return true;
  if (store.dirty && !window.confirm('You have unsaved schedule changes. Leave without saving?')) return false;
});
const showCurrentConfirm = ref(false);

function reload() {
  return store.load(programId.value, userStore.currentSemesterId);
}

onMounted(reload);

async function save(confirmCurrent = false) {
  saveError.value = '';
  try {
    const result = await store.save(confirmCurrent);
    showCurrentConfirm.value = false;
    toast.success('Schedule saved', `${result.created} added, ${result.deactivated} removed, ${result.unchanged} unchanged`);
  } catch (err: any) {
    if (/in progress/i.test(err.message)) {
      showCurrentConfirm.value = true;      // backend wants an explicit OK to edit the current semester
    } else {
      showCurrentConfirm.value = false;
      saveError.value = err.message;
    }
  }
}
</script>

<template>
  <div class="schedule-page">
    <header>
      <h1>Schedule Entry</h1>
      <div class="save-bar">
        <span v-if="store.dirty && userStore.canWrite" class="dirty">Unsaved changes</span>
        <button class="btn-cancel" @click="openCourseCatalog">Course Catalog</button>
        <button
          v-if="userStore.canWrite"
          class="btn-save"
          :disabled="!store.dirty || store.saving || store.loading"
          @click="save()"
        >
          {{ store.saving ? 'Saving...' : 'Save Schedule' }}
        </button>
        <span v-else class="dirty">Read-only (observer)</span>
      </div>
      <p v-if="saveError" class="field-error">{{ saveError }}</p>
    </header>

    <p v-if="store.loading" class="state">Loading schedule...</p>
    <div v-else-if="store.loadError" class="state error">
      <p>{{ store.loadError }}</p>
      <button class="btn-save" @click="reload">Try again</button>
    </div>
    <template v-else>
      <SoPiMappingTable />
      <SixYearScheduleGrid />
      <CourseOutcomeMatrix />
    </template>

    <AddCourseModal />
    <CourseDetailModal />
    <RubricModal />

    <div v-if="showCurrentConfirm" class="modal-overlay" @click.self="showCurrentConfirm = false">
      <div class="modal-content">
        <h3>Change a semester in progress?</h3>
        <p>
          This save changes a semester that is currently under way. Existing entries for it will be retired
          (kept as history) and replaced. Are you sure?
        </p>
        <div class="modal-actions">
          <button class="btn-cancel" @click="showCurrentConfirm = false">Cancel</button>
          <button class="btn-save" @click="save(true)">Yes, save changes</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.schedule-page { max-width: 1300px; margin: 1.5rem auto; padding: 0 1.5rem; color: #fff; }
header { text-align: center; margin-bottom: 2rem; }
header h1 { font-size: 2.25rem; font-weight: 700; margin: 0 0 .75rem; }
.save-bar { display: flex; justify-content: center; align-items: center; gap: 1rem; }
.dirty { color: #fbbf24; font-size: .9rem; }
.state { text-align: center; color: #9ca3af; padding: 2rem; }
.state.error { color: #f87171; }
.field-error { color: #f87171; margin: .5rem 0 0; }
.btn-save { background: #22c55e; color: #fff; border: none; border-radius: 4px; padding: .5rem 1.25rem; font-weight: 600; cursor: pointer; }
.btn-save:disabled { opacity: .45; cursor: not-allowed; }
.btn-cancel { background: #4b5563; color: #fff; border: none; border-radius: 4px; padding: .5rem 1.25rem; font-weight: 600; cursor: pointer; }
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,.75); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.modal-content { background: #2c2c2c; padding: 2rem; border-radius: 8px; width: 460px; max-width: 90vw; border: 1px solid #383838; text-align: center; }
.modal-actions { display: flex; justify-content: center; gap: .75rem; margin-top: 1.25rem; }
</style>
