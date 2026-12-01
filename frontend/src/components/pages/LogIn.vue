<script lang="ts" setup>
import { ref} from 'vue'
import { BaseButton, BaseCard, BaseInput } from "@/components/ui"
import { useRouter } from 'vue-router'
import { useToast } from "@/composables/use-toast.ts"
import { useUserStore } from '@/stores/user-store.ts'

const router = useRouter()
const userStore = useUserStore()
const email_input = ref('')
const password_input = ref('')
const { success, error: showError, warning, info, toast } = useToast();

async function login() {
  try {
    await userStore.login(email_input.value, password_input.value)

    success("Successfully logged in!", "Welcome")

    if (userStore.isSuper) {
      await router.push('/super-admin')
    } else if (userStore.isObserver || userStore.canViewAdmin) {
      await router.push('/admin-dashboard')
    } else if (userStore.isInstructor) {
      await router.push('/dashboard')
    } else {
      await router.push('/')
    }
  } catch (err: any) {
    // Backend exceptions become HTTP responses, not Java class names.
    // BadRequestException  -> 400 + message ("User not found" | "Incorrect password")
    // ResourceNotFoundException -> 404 + message ("User is not assigned to any programs")
    const status = err?.response?.status

    if (status === 400) {
      // credentials: user missing or wrong password
      showError(
        'The login credentials provided do not match.',
        'Login Failed'
      )
    } else if (status === 404) {
      showError(
        'Your account is not assigned to any programs. Contact an administrator.',
        'Login Failed'
      )
    } else {
      showError('Login failed. Please try again.', 'Login Failed')
    }
  }
}
</script>

<template>
  <div class="login">
    <BaseCard class="login-card" title="Login">
      <div>
        <BaseInput
          id="email"
          class="login-input"
          v-model="email_input"
          placeholder="Email"
          :disabled="userStore.isLoading"
        />

        <BaseInput
          id="password"
          class="login-input"
          v-model="password_input"
          placeholder="Password"
          type="password"
          :disabled="userStore.isLoading"
          @keyup.enter="login"
        />

        <BaseButton
          id="submit"
          class="submit-button"
          @click="login"
          :loading="userStore.isLoading"
          :disabled="!email_input || !password_input || userStore.isLoading"
        >
          Submit
        </BaseButton>
      </div>

      <p class="tooltip">
        Forgot your password?
        <router-link to="/reset-password">Reset Password</router-link>.
      </p>
    </BaseCard>
  </div>
</template>

<style scoped>
.login {
  display: flex;
  justify-content: center;
  align-items: center;
}

.login-card {
  width: 50vw;
}

.login-input {
  margin-bottom: var(--spacing-md);
}
</style>
