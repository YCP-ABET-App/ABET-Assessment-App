<script setup lang="ts">
import { ref, watch, onMounted } from "vue";
import { storeToRefs } from "pinia";
import api from "@/api";
import { useUserStore } from "@/stores/user-store";
import BaseCard from "@/components/ui/BaseCard.vue";
import CourseInspectModal from "./CourseInspectModal.vue";
import CourseEditorModal from "./CourseEditorModal.vue";

const { canWrite } = storeToRefs(useUserStore());

interface Course {
  id: number
  courseCode: string
  courseName: string
  courseDescription?: string
  isActive: boolean
}

const props = defineProps<{
  programId: number | null,
  semesterId: number | null
}>();

const loading = ref(false);
const error = ref<string | null>(null);
const courses = ref<Course[]>([]);

const editingCourse = ref<Course | null>(null);

const selectedCourse = ref<Course | null>(null);

function startEdit(course: Course) {
  editingCourse.value = course;
}

async function loadCourses() {
  if (!props.programId || !props.semesterId) {
    courses.value = [];
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    const seRes = await api.get(`/schedule-entry`, {
      params: { programId: props.programId, semesterId: props.semesterId }
    });
    const entries = seRes.data?.data ?? [];
    const courseIds = [...new Set(entries.map((e: { courseId: number }) => e.courseId))];
    const loaded = await Promise.all(
      courseIds.map(async (id) => {
        const res = await api.get(`/courses/${id}`);
        return res.data?.data ?? null;
      })
    );
    courses.value = loaded.filter((c): c is Course => c !== null);
  } catch (err) {
    error.value = "Failed to load courses";
  } finally {
    loading.value = false;
  }
}

watch(() => [props.programId, props.semesterId], loadCourses);
onMounted(loadCourses);

function selectCourse(course: Course) {
  selectedCourse.value = course;
}
</script>

<template>
  <h2 class="h2">Courses</h2>
  <section class="course-listing">

    <div v-if="loading" class="loading-state">
      <p>Loading courses...</p>
    </div>

    <div v-else-if="error" class="error-state">
      <p>{{ error }}</p>
    </div>

    <div v-else class="course-grid-wrap">
      <p v-if="courses.length === 0" class="empty-state">
        No courses scheduled for evaluation this semester.
      </p>

      <div class="course-grid">
        <BaseCard
          v-for="course in courses"
          :key="course.id"
          variant="elevated"
          hoverable
          class="course-card"
          @click="selectCourse(course)"
        >
          <div class="course-card-content">
            <div class="course-code">{{ course.courseCode }}</div>
            <div class="course-info">
              <h3 class="course-name">{{ course.courseName }}</h3>
            </div>

            <button
              v-if="canWrite"
              class="simple-edit-btn"
              @click.stop="startEdit(course)"
              title="Edit course"
            >
              <img src="@/assets/icons/edit-pencil.svg" alt="Edit" class="edit-icon" />
            </button>
          </div>
        </BaseCard>

        <router-link
          v-if="programId && canWrite"
          :to="`/${programId}/schedule-entry`"
          class="add-course-link"
        >
          <BaseCard
            variant="bordered"
            hoverable
            class="course-card add-new-card"
          >
            <div class="add-new-content">
              <span class="add-text">+New Course through Schedule Entry</span>
            </div>
          </BaseCard>
        </router-link>
      </div>
    </div>

    <!-- @vue-ignore -->
    <CourseInspectModal
      :course="selectedCourse"
      @close="selectedCourse = null"
    />

    <CourseEditorModal
      :course="editingCourse"
      @close="editingCourse = null"
      @saved="loadCourses"
    />

  </section>
</template>

<style scoped>
.h2 {
  font-size: 1.5rem;
  margin-bottom: 1rem;
}
.course-listing {
  margin-top: 1.5rem;
}

.course-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 1.25rem;
}

.course-card :deep(.base-card) {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-secondary);
}

.course-card :deep(.card-body) {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.course-card {
  cursor: pointer;
  transition: all 0.2s ease;
  height: 100%;
}

.add-course-link {
  display: block;
  height: 100%;
  text-decoration: none;
  color: inherit;
}

.add-new-card :deep(.base-card) {
  height: 100%;
}

.add-new-content {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 2.5rem;
  height: 100%;
  text-align: center;
}

.add-text {
  font-weight: 600;
  font-size: 1.1rem;
  color: var(--color-text-primary);
}

.course-card-content {
  display: flex;
  flex-direction: row;
  gap: 0.5rem;
  align-items: center;
  height: 100%;
}

.course-code {
  background: var(--color-primary);
  color: white;
  padding: 0.4rem 0.75rem;
  margin-right: 1rem;
  border-radius: 0.4rem;
  font-weight: 600;
  font-size: 0.9rem;
  width: fit-content;
  height: fit-content;
}

.course-info {
  align-items: start;
  text-align: left;
}

.course-name {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
  color: var(--color-text-primary);
}

.course-description {
  margin: 0;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}

.loading-state,
.error-state,
.empty-state {
  text-align: center;
  padding: 2rem;
  color: var(--color-text-secondary);
}

.error-state {
  color: var(--color-error);
}

.course-info {
  flex: 1;
  text-align: left;
}

.simple-edit-btn {
  background: var(--color-primary);
  border: none;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s ease;
  flex-shrink: 0;
}

.simple-edit-btn:hover {
  opacity: 0.25;
}

.edit-icon {
  width: 18px;
  height: 18px;
  display: block;
}
</style>
