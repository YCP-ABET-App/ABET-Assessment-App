<script setup lang="ts">
import { ref, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import { useUserStore } from "@/stores/user-store";
import { storeToRefs } from "pinia";
import api from "@/api";
import { BaseCard } from "@/components/ui";
import { loadSectionPiProgress } from "@/utils/pi-progress";

const router = useRouter();

// ------------------------------
// TYPES
// ------------------------------
interface ProgramUser {
  id: number;
  userId: number;
  programId: number;
  isAdmin?: boolean;
  adminStatus?: boolean;
}

interface InstructorDashboardSection {
  id: number;
  courseCode: string;
  instructorName: string;
  indicators: SectionIndicatorInfo[]; // changed from tuple to array
}

interface SectionIndicatorInfo {
  sectionId: number;
  indicatorStatus: boolean;
}

// ------------------------------
// STORE REFERENCES
// ------------------------------
const userStore = useUserStore();
const { currentProgramId: programId, currentSemesterId: semesterId } = storeToRefs(userStore);

// ------------------------------
// STATE
// ------------------------------
const sections = ref<InstructorDashboardSection[]>([]);
const programUserId = ref<number | null>(null);
const isLoading = ref<boolean>(false);
const errorMessage = ref<string | null>(null);

// ------------------------------
// LOAD PROGRAM USER FOR CURRENT PROGRAM
// ------------------------------
async function loadProgramUserId() {
  if (!programId.value) return;

  const res = await api.get(`/program/${programId.value}/users`);
  const programUsers = res.data.data as ProgramUser[];

  const me = programUsers.find((pu) => pu.userId === userStore.userId);
  if (!me) throw new Error("User is not assigned to this program");

  programUserId.value = me.id;
}


// ------------------------------
// LOAD INSTRUCTOR COURSE LIST
// ------------------------------
async function loadInstructorSections() {
  if (!programUserId.value || !semesterId.value || !userStore.userId) return;

  // First, query the section user table to find what sections are assigned to the user
  let sectionUserRes = null;
  try{
    sectionUserRes = await api.get("/section-user", { params:
        {
          userId: userStore.userId
        }
    });
  } finally {
    console.log("Section User Results: ", sectionUserRes)
  }

  // Extract section IDs from the section user results
  const sectionUserData = sectionUserRes?.data?.data ?? [];

  if(sectionUserData.length === 0) {
    console.warn("No sections found for user");
    return;
  }

  let sectionIds: any[] = [];

  sectionUserData.forEach((su: any) => {
    sectionIds.push(su.sectionId);
  })

  const sectionRes = await api.get("/section", {
    params: {
      ids: sectionIds,
      semesterId: semesterId.value,
      programId: programId.value
    },
  });

  const responseData = sectionRes.data.data;
  const rawSections = responseData.sections;
  const rawCourses = responseData.courses;

  const scheduleRes = await api.get("/schedule-entry", {
    params: {
      programId: programId.value,
      semesterId: semesterId.value
    }
  });
  const scheduleEntries = scheduleRes.data?.data ?? [];
  const measuresByEntryId = new Map<number, any[]>();

  const results: InstructorDashboardSection[] = [];

  for (const section of rawSections) {
    const course = rawCourses.find((c: any) => c.id === section.courseId);
    if (!course) {
      console.warn(`No course found for section ${section.id}`);
      continue;
    }

    const indicators = await loadSectionPiProgress(
      section,
      Number(programId.value),
      scheduleEntries,
      measuresByEntryId
    );

    results.push({
      id: section.id,
      courseCode: `${course.courseCode} ${course.courseName} ${section.sectionNumber}`,
      instructorName: `${userStore.user?.firstName} ${userStore.user?.lastName}`,
      indicators
    });
  }

  sections.value = results;
}

function openSectionDetails(sectionId: number) {
  router.push(`/section/${sectionId}`);
}

// ------------------------------
// COMBINED LOADER
// ------------------------------
async function reload() {
  if (!programId.value) {
    errorMessage.value = "No program selected. Please select a program from the navigation menu.";
    return;
  }

  if (!semesterId.value) {
    errorMessage.value = "No semester selected. Please select a semester from the navigation menu.";
    return;
  }

  isLoading.value = true;
  errorMessage.value = null;

  try {
    await loadProgramUserId();
    await loadInstructorSections();
  } catch (err) {
    console.error(err);
    errorMessage.value = "Failed to load instructor dashboard";
  } finally {
    isLoading.value = false;
  }
}

onMounted(reload);

// Reload when program ID or semester ID or course ID changes
watch([programId, semesterId], () => {
  // Reset sections when semester changes to avoid showing stale data
  sections.value = [];
  reload();
});
</script>

<template>
  <section v-if="!isLoading" class="instructor-dashboard">
    <h1>Instructor Dashboard</h1>

    <h3>Your Assigned Sections</h3>

    <div v-if="errorMessage" class="error">
      {{ errorMessage }}
    </div>

    <div v-else-if="!programId || !semesterId ">
      <p class="info-message">
        Please select a program and semester from the navigation menu to view your sections.
      </p>
    </div>

    <div v-else-if="sections.length === 0">
      <p>No sections assigned for the current semester.</p>
    </div>

    <div v-else class="section-grid">
      <BaseCard
        v-for="section in sections"
        :key="section.id"
        class="section-card"
        variant="elevated"
        hoverable
        @click="openSectionDetails(section.id)"
      >
        <div class="section-card-content">
          <div class="section-course-code">
            <h3>{{ section.courseCode }}</h3>
          </div>
        </div>
        <div class="section-header">
          <div class="section-stats">
            <p class="measures-count">
              {{ section.indicators.filter(i => i.indicatorStatus).length }} / {{ section.indicators.length }} indicators complete
            </p>
          </div>
        </div>
      </BaseCard>
    </div>
  </section>

  <section v-else class="loading-screen">
    Loading instructor dashboard...
  </section>
</template>

<style scoped>
.section-course-code {
  align-items: start;
  text-align: center;
}

.section-card-content {
  display: flex;
  flex-direction: row;
  gap: 0.5rem;
  align-items: center;
  height: 100%;
}

.section-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 1.25rem;
}

.section-card :deep(.base-card) {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-secondary);
}

/* Make card-body expand to fill available space */
.section-card :deep(.card-body) {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.section-card {
  cursor: pointer;
  transition: all 0.2s ease;
  height: 100%;
}

.instructor-dashboard {
  margin: 2rem;
}

.error {
  color: red;
  margin-bottom: 1rem;
  padding: 1rem;
  background-color: #fee;
  border-radius: 0.5rem;
}

.info-message {
  color: #9ca3af;
  padding: 1rem;
  background-color: rgb(36, 36, 36);
  border-radius: 0.5rem;
  text-align: center;
}

.sections-container {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.section-card {
  background-color: var(--color-bg-secondary);
  border-radius: 0.75rem;
  overflow: hidden;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 1rem;
  cursor: pointer;
  transition: background-color 0.2s;
}

.section-header:hover {
  background-color: rgb(43, 43, 43);
}

.section-info h3 {
  margin: 0 0 0.25rem 0;
  font-size: 1.125rem;
  color: white;
}

.instructor-name {
  margin: 0;
  color: #9ca3af;
  font-size: 0.8125rem;
}

.section-stats {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.measures-count {
  color: #9ca3af;
  font-size: 0.8125rem;
}

.expand-button {
  background: none;
  border: none;
  color: white;
  font-size: 0.875rem;
  cursor: pointer;
  transition: transform 0.2s;
  padding: 0.25rem;
}

.expand-button.expanded {
  transform: rotate(0deg);
}

.measures-container {
  padding: 0 1rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.no-measures {
  padding: 1.5rem;
  text-align: center;
  color: #9ca3af;
  font-style: italic;
}

.loading-screen {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 50vh;
  font-size: 1.25rem;
  color: #9ca3af;
}
</style>
