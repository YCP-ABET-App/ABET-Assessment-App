
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import api from '@/api';
import BaseModal from '@/components/ui/BaseModal.vue';
import InstructorCreation from '@/components/InstructorCreation.vue';

interface Institution {
  id: number;
  name: string;
  color: number | null;
  logo: string | null;
}

/** Sentinel for the "create a new user" option in the initial-admin dropdown. */
const CREATE_NEW_USER = -1;

interface Program {
  id: number;
  name: string;
  institution: string;
  active: boolean;
  assignedAdmins: User[];
  /** All program_user rows (admins and instructors), used to promote an existing instructor to admin. */
  members: ProgramUser[];
}

interface ProgramUser {
  id: number;
  userId: number;
  isAdmin?: boolean;
  adminStatus?: boolean;
}

interface User {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}
const selectedAdminByProgram = ref<Record<number, number | null>>({});
const assigningAdminToProgram = ref<number | null>(null);

const programs = ref<Program[]>([]);
const loading = ref(false);
const creating = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const users = ref<User[]>([]);
const loadingUsers = ref(false);



const selectedProgramName = ref('');
const institutionName = ref('');
const initialAdminId = ref<number | null>(null);
const showCreateForm = ref(true);

const finalInstitutionName = computed(() =>
  institutionName.value.trim()
);

const finalProgramName = computed(() =>
  selectedProgramName.value.trim()
);


const existingProgramNames = computed(() =>
  [...new Set(
    programs.value
      .map(program => program.name?.trim())
      .filter((name): name is string => !!name)
  )].sort()
);

// Institution table names plus any names already used on programs (program.institution is a plain string)
const existingInstitutions = computed(() =>
  [...new Set(
    [
      ...institutions.value.map(inst => inst.name?.trim()),
      ...programs.value.map(program => program.institution?.trim()),
    ].filter((name): name is string => !!name)
  )].sort()
);

// ---------- Institutions ----------
const institutions = ref<Institution[]>([]);
const loadingInstitutions = ref(false);
const savingInstitutionId = ref<number | null>(null);
const editingInstitutionId = ref<number | null>(null);
const institutionForm = ref({ name: '', color: '#1e3a8a', logo: '' });
const newInstitutionForm = ref({ name: '', color: '#1e3a8a', logo: '' });
const creatingInstitution = ref(false);

function colorIntToHex(color: number | null | undefined): string {
  if (color == null || !Number.isFinite(color)) return '#1e3a8a';
  return '#' + (color & 0xffffff).toString(16).padStart(6, '0');
}

function colorHexToInt(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

async function loadInstitutions() {
  loadingInstitutions.value = true;
  try {
    const response = await api.get('/institution?page=0&size=100');
    const payload = getPayload(response);
    institutions.value = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.content)
        ? payload.content
        : [];
  } catch (error: any) {
    errorMessage.value =
      error?.response?.data?.message ?? 'Could not load institutions.';
  } finally {
    loadingInstitutions.value = false;
  }
}

function startEditingInstitution(inst: Institution) {
  editingInstitutionId.value = inst.id;
  institutionForm.value = {
    name: inst.name ?? '',
    color: colorIntToHex(inst.color),
    logo: inst.logo ?? '',
  };
}

function cancelEditingInstitution() {
  editingInstitutionId.value = null;
}

function institutionPayload(form: { name: string; color: string; logo: string }) {
  return {
    name: form.name.trim(),
    color: colorHexToInt(form.color),
    logo: form.logo.trim() || null,
  };
}

async function saveInstitution(id: number) {
  errorMessage.value = '';
  successMessage.value = '';
  if (!institutionForm.value.name.trim()) {
    errorMessage.value = 'Institution name is required.';
    return;
  }
  savingInstitutionId.value = id;
  try {
    await api.put(`/institution/${id}`, institutionPayload(institutionForm.value));
    successMessage.value = 'Institution updated.';
    editingInstitutionId.value = null;
    await loadInstitutions();
  } catch (error: any) {
    errorMessage.value =
      error?.response?.data?.message ?? 'Could not update institution.';
  } finally {
    savingInstitutionId.value = null;
  }
}

async function createInstitution() {
  errorMessage.value = '';
  successMessage.value = '';
  const name = newInstitutionForm.value.name.trim();
  if (!name) {
    errorMessage.value = 'Institution name is required.';
    return;
  }
  if (institutions.value.some(inst => inst.name?.trim().toLowerCase() === name.toLowerCase())) {
    errorMessage.value = 'An institution with this name already exists.';
    return;
  }
  creatingInstitution.value = true;
  try {
    await api.post('/institution', institutionPayload(newInstitutionForm.value));
    successMessage.value = `Institution "${name}" was added.`;
    newInstitutionForm.value = { name: '', color: '#1e3a8a', logo: '' };
    await loadInstitutions();
  } catch (error: any) {
    errorMessage.value =
      error?.response?.data?.message ?? 'Could not add institution.';
  } finally {
    creatingInstitution.value = false;
  }
}

// ---------- Create a new user as program admin ----------
const createAdminForProgramId = ref<number | null>(null);

function openCreateAdmin(programId: number) {
  createAdminForProgramId.value = programId;
}

async function handleAdminCreated() {
  const program = programs.value.find(p => p.id === createAdminForProgramId.value);
  createAdminForProgramId.value = null;
  successMessage.value = program
    ? `New administrator added to ${program.name}.`
    : 'New administrator added.';
  await Promise.all([loadPrograms(), loadUsers()]);
}

function getPayload(response: any): any {
  const body = response?.data ?? response;
  return body?.data ?? body;
}


async function loadPrograms() {
  loading.value = true;
  errorMessage.value = '';

  try {
    const response = await api.get('/program?page=0&size=100');
    const payload = getPayload(response);

    const rawPrograms = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.content)
        ? payload.content
        : [];

    const normalizedPrograms = rawPrograms.map((p: any) => ({
      ...p,
      id: p.id ?? p.programId,
      name: p.name ?? p.programName ?? '',
      institution: p.institution ?? '',
      active: p.active ?? p.isActive ?? false,
      assignedAdmins: [] as User[],
      members: [] as ProgramUser[],
    }));

    console.log('Normalized programs:', normalizedPrograms);

    console.log('Programs returned by backend:', rawPrograms);

    programs.value = await Promise.all(
      normalizedPrograms.map(async (program: Program) => {
        if (program.id == null) {
          console.warn('Program is missing its ID:', program);
          return program;
        }

        try {
          const assignmentResponse = await api.get(
            `/program/${program.id}/users`
          );

          const assignments = getPayload(assignmentResponse);
          const programUsers: ProgramUser[] = Array.isArray(assignments)
            ? assignments
            : Array.isArray(assignments?.content)
              ? assignments.content
              : [];

          const adminAssignments = programUsers.filter(
            (assignment) =>
              assignment.isAdmin === true ||
              assignment.adminStatus === true
          );

          const admins = await Promise.all(
            adminAssignments.map(async (assignment) => {
              try {
                const userResponse = await api.get(
                  `/users/${assignment.userId}`
                );

                return getPayload(userResponse) as User;
              } catch (error) {
                console.error(
                  `Could not load user ${assignment.userId} for program ${program.id}`,
                  error
                );
                return null;
              }
            })
          );

          return {
            ...program,
            assignedAdmins: admins.filter(
              (admin): admin is User => admin !== null
            ),
            members: programUsers,
          };
        } catch (error) {
          console.error(
            `Could not load users for program ${program.id}`,
            error
          );

          return program;
        }
      })
    );
  } catch (error: any) {
    errorMessage.value =
      error?.response?.data?.message ??
      'Could not load programs. Please try again.';
  } finally {
    loading.value = false;
  }
}


async function loadUsers() {
  loadingUsers.value = true;

  try {
    // Backend caps page size at 100 (BaseController.MAX_PAGE_SIZE)
    const response = await api.get('/users?page=0&size=100');
    const payload = getPayload(response);

    const allUsers: (User & { role?: string })[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.content)
        ? payload.content
        : [];
    // Super admins aren't program members, so don't offer them as program admins
    users.value = allUsers.filter(user => user.role !== 'SUPER');
  } catch (error: any) {
    errorMessage.value =
      error?.response?.data?.message ??
      'Could not load users. Please try again.';
  } finally {
    loadingUsers.value = false;
  }
}


async function createProgram() {
  errorMessage.value = '';
  successMessage.value = '';

  if (!finalProgramName.value) {
    errorMessage.value = 'Select a program name.';
    return;
  }

  if (!finalInstitutionName.value) {
    errorMessage.value = 'Select an institution.';
    return;
  }

  const createNewAdmin = initialAdminId.value === CREATE_NEW_USER;

  if (
    !createNewAdmin && (
      initialAdminId.value === null ||
      !Number.isInteger(initialAdminId.value) ||
      initialAdminId.value <= 0
    )
  ) {
    errorMessage.value = 'Select an initial administrator.';
    return;
  }

  const duplicate = programs.value.some(
    program =>
      program.name.trim().toLowerCase() ===
      finalProgramName.value.toLowerCase() &&
      program.institution.trim().toLowerCase() ===
      finalInstitutionName.value.toLowerCase()
  );

  if (duplicate) {
    errorMessage.value =
      'This program already exists at the selected institution.';
    return;
  }

  creating.value = true;

  let createdProgram: any = null;

  try {
    const response = await api.post('/program', {
      name: finalProgramName.value,
      institution: finalInstitutionName.value,
      active: true,
    });

    createdProgram = getPayload(response);

    const programId =
      createdProgram?.id ?? createdProgram?.programId;

    if (!programId) {
      throw new Error(
        'Program was created, but the server did not return its ID.'
      );
    }

    if (!createNewAdmin) {
      await api.post(`/program/${programId}/users`, {
        userId: initialAdminId.value,
        isAdmin: true,
      });
    }

    successMessage.value = createNewAdmin
      ? `Program "${finalProgramName.value}" was created. Enter the new administrator's details.`
      : `Program "${finalProgramName.value}" was created successfully.`;

    selectedProgramName.value = '';
    institutionName.value = '';
    initialAdminId.value = null;

    await loadPrograms();

    if (createNewAdmin) {
      openCreateAdmin(Number(programId));
    }

  } catch (error: any) {
    const message =
      error?.response?.data?.message ??
      error?.message ??
      'An unexpected error occurred.';

    errorMessage.value = createdProgram
      ? `Program ${createdProgram.id ?? createdProgram.programId} may have been created, but assigning its administrator failed: ${message}`
      : message;

    await loadPrograms();

  } finally {
    creating.value = false;
  }
}

async function assignAdditionalAdmin(programId: number) {
  errorMessage.value = '';
  successMessage.value = '';

  const adminId = selectedAdminByProgram.value[programId];

  if (!adminId) {
    errorMessage.value = 'Please select an administrator.';
    return;
  }

  const program = programs.value.find(p => p.id === programId);

  if (!program) {
    errorMessage.value = 'Program not found.';
    return;
  }

  const alreadyAssigned = program.assignedAdmins.some(
    admin => admin.id === adminId
  );

  if (alreadyAssigned) {
    errorMessage.value =
      'This administrator is already assigned to this program.';
    return;
  }

  assigningAdminToProgram.value = programId;

  try {
    // Already an instructor in this program? Promote that membership; a second POST would 409.
    const existingMembership = program.members.find(m => Number(m.userId) === Number(adminId));

    if (existingMembership) {
      await api.put(`/program/${programId}/users/${existingMembership.id}`, {
        adminStatus: true,
      });
    } else {
      await api.post(`/program/${programId}/users`, {
        userId: adminId,
        isAdmin: true,
      });
    }

    successMessage.value =
      'Administrator successfully added to ' + program.name + '.';

    selectedAdminByProgram.value[programId] = null;

    await loadPrograms();
  } catch (error: any) {
    errorMessage.value =
      error?.response?.data?.message ??
      'Could not assign administrator to this program.';
  } finally {
    assigningAdminToProgram.value = null;
  }
}



function startAddingProgram() {
  showCreateForm.value = true;

  selectedProgramName.value = '';
  institutionName.value = '';
  initialAdminId.value = null;

  errorMessage.value = '';
  successMessage.value = '';
}


onMounted(() => {
  loadPrograms();
  loadUsers();
  loadInstitutions();
});

</script>


<template>
  <div class="page-container">
    <main class="content-area">
      <div class="super-admin-page">
        <header class="page-title-banner">
          <h1>Super Admin Dashboard</h1>
          <p class="subtitle">
            Manage programs, assign administrators, and configure institution-wide settings.
          </p>
        </header>

        <div v-if="errorMessage" class="message error-message" role="alert">
          {{ errorMessage }}
        </div>

        <div v-if="successMessage" class="message success-message" role="status">
          {{ successMessage }}
        </div>


        <section class="section-card">
          <div class="section-heading">
            <div>
              <h2>Create a Program</h2>
              <p>
                Create a program and assign its initial administrator.
              </p>
            </div>
          </div>

          <form
            v-if="showCreateForm"
            class="program-form"
            @submit.prevent="createProgram"
          >
            <div class="form-field">
              <label for="program-name">Program Name</label>

              <input
                id="program-name"
                v-model="selectedProgramName"
                type="text"
                placeholder="Enter a new program name"
                maxlength="255"
                required
              />
            </div>

            <div class="form-field">
              <label for="program-institution">Institution</label>

              <select
                id="program-institution"
                v-model="institutionName"
                required
              >
                <option value="" disabled>Select an institution</option>

                <option
                  v-for="institution in existingInstitutions"
                  :key="institution"
                  :value="institution"
                >
                  {{ institution }}
                </option>
              </select>
            </div>

            <div class="form-field full-width">
              <label for="initial-admin">Initial Administrator</label>

              <select
                id="initial-admin"
                v-model="initialAdminId"
                required
                :disabled="loadingUsers"
              >
                <option :value="null" disabled>
                  {{ loadingUsers ? 'Loading users...' : 'Select an administrator' }}
                </option>

                <option :value="CREATE_NEW_USER">+ Create a new user</option>

                <option
                  v-for="user in users"
                  :key="user.id"
                  :value="user.id"
                >
                  {{ user.firstName }} {{ user.lastName }}
                  ({{ user.email }})
                </option>
              </select>

              <small>
                Choose an existing user, or create a new one (you'll enter their details after the program is created).
              </small>
            </div>

            <div class="form-actions full-width">
              <button
                class="primary-button"
                type="submit"
                :disabled="creating"
              >
                {{ creating ? 'Creating Program...' : 'Create Program' }}
              </button>
            </div>
          </form>
        </section>


        <section class="section-card">
          <div class="section-heading programs-heading">
            <div>
              <h2>All Programs</h2>
            </div>

            <div class="program-list-actions">
              <span class="count-badge">
                {{ programs.length }} loaded
              </span>

              <button
                class="secondary-button"
                type="button"
                :disabled="loading"
                @click="loadPrograms"
              >
                <span aria-hidden="true">↻</span>
                {{ loading ? 'Refreshing...' : 'Refresh Programs' }}
              </button>
            </div>
          </div>

          <div
            v-if="loading && programs.length === 0"
            class="empty-state"
          >
            Loading programs...
          </div>

          <div
            v-else-if="programs.length === 0"
            class="empty-state"
          >
            No programs were found.
          </div>

          <div v-else class="table-wrapper">
            <table>
              <thead>
              <tr>
                <th>Program</th>
                <th>Institution</th>
                <th>Assigned Administrator</th>
                <th>Status</th>
              </tr>
              </thead>

              <tbody>
              <tr v-for="program in programs" :key="program.id">

                <td class="program-name-cell">
                  {{ program.name || 'Not provided' }}
                </td>

                <td>
                  <strong>{{ program.institution }}</strong>
                </td>

                <td>
                  <div
                    v-if="program.assignedAdmins?.length"
                    class="assigned-admins"
                  >
                    <div
                      v-for="admin in program.assignedAdmins"
                      :key="admin.id"
                      class="assigned-admin"
                    >
                      <strong>
                        {{ admin.firstName }} {{ admin.lastName }}
                      </strong>
                      <small>{{ admin.email }}</small>
                    </div>
                  </div>

                  <span v-else class="no-admin">
    No administrator assigned
  </span>

                  <div class="add-admin-control">
                    <select
                      v-model="selectedAdminByProgram[program.id]"
                      :disabled="assigningAdminToProgram === program.id"
                    >
                      <option :value="null" disabled>
                        Select an administrator
                      </option>

                      <option
                        v-for="user in users.filter(
          user => !program.assignedAdmins.some(
            admin => admin.id === user.id
          )
        )"
                        :key="user.id"
                        :value="user.id"
                      >
                        {{ user.firstName }} {{ user.lastName }} ({{ user.email }})
                        <template v-if="program.members.some(m => Number(m.userId) === user.id)">
                          · instructor here
                        </template>
                      </option>
                    </select>

                    <button
                      class="primary-button add-admin-button"
                      type="button"
                      :disabled="
                      !selectedAdminByProgram[program.id] ||
                       assigningAdminToProgram === program.id
                      "
                      @click="assignAdditionalAdmin(program.id)"
                    >
                      {{
                        assigningAdminToProgram === program.id
                          ? 'Adding...'
                          : 'Add Admin'
                      }}
                    </button>

                    <button
                      class="secondary-button add-admin-button"
                      type="button"
                      @click="openCreateAdmin(program.id)"
                    >
                      New Admin
                    </button>
                  </div>
                </td>

                <td>

      <span
        class="status"
        :class="
          program.active ? 'status-active' : 'status-inactive'
        "
      >
        {{ program.active ? 'Active' : 'Inactive' }}
      </span>
                </td>
              </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="section-card">
          <div class="section-heading">
            <div>
              <h2>Institutions</h2>
              <p>
                Add institutions and edit their name, color, and logo.
              </p>
            </div>
          </div>

          <div v-if="loadingInstitutions && institutions.length === 0" class="empty-state">
            Loading institutions...
          </div>

          <div v-else-if="institutions.length === 0" class="empty-state">
            No institutions yet. Add one below.
          </div>

          <div v-else class="table-wrapper">
            <table>
              <thead>
              <tr>
                <th>Name</th>
                <th>Color</th>
                <th>Logo</th>
                <th></th>
              </tr>
              </thead>
              <tbody>
              <tr v-for="inst in institutions" :key="inst.id">
                <template v-if="editingInstitutionId === inst.id">
                  <td>
                    <input v-model="institutionForm.name" type="text" maxlength="100" required />
                  </td>
                  <td>
                    <input v-model="institutionForm.color" type="color" class="color-input" />
                  </td>
                  <td>
                    <input v-model="institutionForm.logo" type="text" maxlength="20" placeholder="Optional" />
                  </td>
                  <td class="row-actions">
                    <button
                      class="primary-button"
                      type="button"
                      :disabled="savingInstitutionId === inst.id"
                      @click="saveInstitution(inst.id)"
                    >
                      {{ savingInstitutionId === inst.id ? 'Saving...' : 'Save' }}
                    </button>
                    <button class="secondary-button" type="button" @click="cancelEditingInstitution">
                      Cancel
                    </button>
                  </td>
                </template>
                <template v-else>
                  <td><strong>{{ inst.name }}</strong></td>
                  <td>
                    <span class="color-swatch" :style="{ background: colorIntToHex(inst.color) }"></span>
                  </td>
                  <td>{{ inst.logo || '—' }}</td>
                  <td class="row-actions">
                    <button class="secondary-button" type="button" @click="startEditingInstitution(inst)">
                      Edit
                    </button>
                  </td>
                </template>
              </tr>
              </tbody>
            </table>
          </div>

          <form class="program-form institution-add-form" @submit.prevent="createInstitution">
            <div class="form-field">
              <label for="new-institution-name">New Institution Name</label>
              <input
                id="new-institution-name"
                v-model="newInstitutionForm.name"
                type="text"
                maxlength="100"
                placeholder="e.g. York College of Pennsylvania"
                required
              />
            </div>

            <div class="form-field">
              <label for="new-institution-logo">Logo</label>
              <input
                id="new-institution-logo"
                v-model="newInstitutionForm.logo"
                type="text"
                maxlength="20"
                placeholder="Optional"
              />
            </div>

            <div class="form-field">
              <label for="new-institution-color">Color</label>
              <input
                id="new-institution-color"
                v-model="newInstitutionForm.color"
                type="color"
                class="color-input"
              />
            </div>

            <div class="form-actions full-width">
              <button class="primary-button" type="submit" :disabled="creatingInstitution">
                {{ creatingInstitution ? 'Adding...' : 'Add Institution' }}
              </button>
            </div>
          </form>
        </section>

        <BaseModal
          :is-open="createAdminForProgramId !== null"
          title="Create Program Administrator"
          size="md"
          @close="createAdminForProgramId = null"
        >
          <InstructorCreation
            v-if="createAdminForProgramId !== null"
            :key="createAdminForProgramId"
            :program-id="createAdminForProgramId"
            :default-program-admin="true"
            @success="handleAdminCreated"
            @cancel="createAdminForProgramId = null"
          />
          <template #footer><span></span></template>
        </BaseModal>
      </div>
    </main>
  </div>
</template>



<style scoped>
.page-container {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background-color: var(--color-background-base);
}

.content-area {
  flex: 1;
  background-color: var(--color-background-soft);
}

.color-input {
  width: 3rem;
  height: 2.25rem;
  padding: 0.125rem;
  cursor: pointer;
}

.color-swatch {
  display: inline-block;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 4px;
  border: 1px solid var(--color-border-dark);
  vertical-align: middle;
}

.row-actions {
  display: flex;
  gap: 0.5rem;
  justify-content: flex-end;
}

.institution-add-form {
  margin-top: 1.25rem;
}

.super-admin-page {
  width: min(1200px, 100%);
  margin: 0 auto;
  padding: 32px 24px 56px;
  color: var(--color-text-primary);
}

/* Centered title banner */
.page-title-banner {
  background: transparent;
  text-align: center;
  padding: 2rem 0;
  border-radius: 0;
}

.page-title-banner h1 {
  color: white;
}

.page-title-banner .eyebrow,
.page-title-banner p {
  color: white;
}

.page-title-banner .subtitle {
  max-width: 680px;
  margin: 12px auto 0;
  color: #edf2f7;
  line-height: 1.6;
}

/* Section cards */
.section-card {
  margin-top: 24px;
  padding: 24px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background-color: #ffffff;
  box-shadow: 0 2px 8px rgb(0 0 0 / 4%);
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}

.section-heading h2 {
  margin: 0;
  color: #263746;
  font-size: 1.3rem;
  font-weight: 700;
}

.section-heading p {
  margin: 8px 0 0;
  color: #62666d;
  line-height: 1.5;
}

/* Program list heading and refresh controls */
.programs-heading {
  flex-wrap: wrap;
}

.program-list-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 12px;
}

.count-badge {
  display: inline-block;
  padding: 7px 11px;
  border-radius: 999px;
  background-color: #edf1f5;
  color: #394957;
  font-size: 0.85rem;
  font-weight: 600;
  white-space: nowrap;
}

/* Forms */
.program-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.full-width {
  grid-column: 1 / -1;
}

.form-field label {
  color: #303640;
  font-size: 0.92rem;
  font-weight: 600;
}

.form-field input,
.form-field select {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid #cfd2d8;
  border-radius: 7px;
  background-color: #ffffff;
  color: #202124;
  font: inherit;
}

.form-field input:focus,
.form-field select:focus {
  outline: 2px solid #536dfe;
  outline-offset: 1px;
}

.form-field input:disabled,
.form-field select:disabled {
  cursor: not-allowed;
  background-color: #f0f1f3;
  opacity: 0.7;
}

.form-field small {
  color: #62666d;
  line-height: 1.4;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
}

/* Buttons */
.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  padding: 10px 16px;
  border: 1px solid transparent;
  border-radius: 7px;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    box-shadow 0.2s ease;
}

.primary-button {
  background-color: #263746;
  color: #ffffff;
}

.primary-button:hover:not(:disabled) {
  background-color: #354c60;
}

.secondary-button {
  border-color: #cfd6de;
  background-color: #ffffff;
  color: #263746;
}

.secondary-button:hover:not(:disabled) {
  background-color: #edf1f5;
}

.primary-button:disabled,
.secondary-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

/* Program table */
.table-wrapper {
  width: 100%;
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

th,
td {
  padding: 14px 12px;
  border-bottom: 1px solid #e4e5e9;
  vertical-align: middle;
}

th {
  background-color: #f6f7f9;
  color: #555d67;
  font-size: 0.82rem;
  font-weight: 700;
}

tbody tr:hover {
  background-color: #f8fafc;
}

.program-name-cell {
  color: #263746;
  font-weight: 600;
}

.table-wrapper td {
  color: #263746;
}

.status {
  display: inline-block;
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
}

.status-active {
  background-color: #e4f5e9;
  color: #216e3a;
}

.status-inactive {
  background-color: #f0f0f0;
  color: #595959;
}

/* Messages and empty states */
.message {
  margin: 16px 0;
  padding: 13px 16px;
  border: 1px solid;
  border-radius: 8px;
  line-height: 1.5;
}

.error-message {
  border-color: #e8b5b5;
  background-color: #fff1f1;
  color: #8c2424;
}

.success-message {
  border-color: #a9d9b5;
  background-color: #effaf1;
  color: #216e3a;
}

.empty-state {
  padding: 28px 12px;
  color: #62666d;
  text-align: center;
}

.assigned-admins {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.assigned-admin {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.assigned-admin strong {
  color: #263746;
  font-size: 0.9rem;
}

.assigned-admin small,
.no-admin {
  color: #62666d;
  font-size: 0.82rem;
}

.add-admin-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
  min-width: 160px;
}

.add-admin-control select {
  box-sizing: border-box;
  width: 100%;
  min-height: 38px;
  padding: 8px;
  border: 1px solid #cfd2d8;
  border-radius: 7px;
  background-color: white;
  color: #202124;
  font: inherit;
}

.add-admin-button {
  width: 100%;
  min-height: 36px;
  padding: 7px 12px;
  font-size: 0.85rem;
}

/* Responsive layout */
@media (max-width: 700px) {
  .super-admin-page {
    padding: 20px 14px 36px;
  }

  .page-title-banner {
    padding: 26px 16px;
  }

  .section-card {
    padding: 18px;
  }

  .section-heading {
    align-items: flex-start;
  }

  .programs-heading {
    flex-direction: column;
  }

  .program-list-actions {
    justify-content: flex-start;
  }

  .program-form {
    grid-template-columns: 1fr;
  }

  .full-width {
    grid-column: auto;
  }

  .form-actions {
    justify-content: stretch;
  }

  .form-actions button {
    width: 100%;
  }
}
</style>

