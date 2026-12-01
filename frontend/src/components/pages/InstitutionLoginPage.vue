<script lang="ts" setup>
import { ref, onMounted } from 'vue'
import { BaseButton, BaseCard } from "@/components/ui"
import { useRouter } from 'vue-router'
import { useToast } from "@/composables/use-toast.ts"
import api from "@/api"

const router = useRouter()
const institutionId = ref('')
const institutions = ref<{ id: number; name: string }[]>([])
const isLoading = ref(false)
const { success, error: showError } = useToast()

onMounted(async () => {
  try {
    const { data } = await api.get('/institution/public')
    institutions.value = data
  } catch {
    showError('Could not load institutions', 'Error')
  }
})

async function handleInstitutionSubmit() {
  if (!institutionId.value) {
    showError('Please select an institution', 'Validation Error')
    return
  }

  isLoading.value = true
  try {
    const response = await api.post('/institution/login', null, {
      params: { institutionId: institutionId.value }
    })

    if (response.data?.data) {
      localStorage.setItem('selectedInstitutionId', institutionId.value)
      success('Institution verified successfully', 'Welcome')
      await router.push('/login')
    } else {
      showError('Invalid institution', 'Verification Failed')
    }
  } catch (err: any) {
    const errorMessage = err?.response?.data?.message || 'Failed to validate institution'
    showError(errorMessage, 'Error')
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div class="institution-login">
    <BaseCard class="institution-card" title="Welcome to ABET Assessment">
      <p class="intro-text">
        Please select your institution to continue.
      </p>

      <div>
        <select
          id="institution_id"
          class="institution-input"
          v-model="institutionId"
          :disabled="isLoading"
        >
          <option value="" disabled>Select an institution</option>
          <option v-for="i in institutions" :key="i.id" :value="i.id">
            {{ i.name }}
          </option>
        </select>

        <BaseButton
          id="submit"
          class="submit-button"
          @click="handleInstitutionSubmit"
          :loading="isLoading"
          :disabled="!institutionId || isLoading"
        >
          Continue
        </BaseButton>
      </div>

      <p class="tooltip">
        Don't see your institution? Contact your administrator.
      </p>
    </BaseCard>
  </div>
</template>

<style scoped>
.institution-login {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
}

.institution-card {
  width: 50vw;
  max-width: 500px;
}

.intro-text {
  margin-bottom: var(--spacing-md);
  color: var(--text-secondary);
  text-align: center;
}

.institution-input {
  width: 100%;
  margin-bottom: var(--spacing-md);
  padding: var(--spacing-sm);
  font-size: inherit;
}

.submit-button {
  width: 100%;
  margin-bottom: var(--spacing-md);
}
</style>