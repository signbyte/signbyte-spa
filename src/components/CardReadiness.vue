<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { isPhone } from '@/lib/device'
import { askCardState, WEB_EID_INSTALL_URL, type CardState } from '@/lib/webeid'

// The line under the ID card option: whether the browser extension and the eID
// program answer. It informs and never blocks, so the option stays pressable in
// every state. Asked when the option appears, again on "Check again", and again by
// itself when the person comes back to a page on which something was missing: they may
// have been installing it. Not on a phone or a tablet, where the line is not there.
const { t } = useI18n()
const phone = isPhone()

// 'silent' is the first moment of asking: a healthy computer answers within it,
// and words that flash by would only be noise.
const state = ref<'silent' | 'checking' | CardState>('silent')
let gone = false
let quiet: ReturnType<typeof setTimeout> | undefined

const line = ref<HTMLElement>()

async function ask(how: 'open' | 'again'): Promise<void> {
  // Asking again takes the button away. If it had the keyboard's focus, the focus moves to
  // the line, which then reads out what came of it.
  if (how === 'again' && line.value?.contains(document.activeElement)) line.value.focus()
  state.value = how === 'open' ? 'silent' : 'checking'
  if (how === 'open') {
    // Longer than the library's own one-second wait before it asks.
    quiet = setTimeout(() => {
      if (state.value === 'silent') state.value = 'checking'
    }, 1500)
  }
  const answer = await askCardState()
  if (gone) return
  clearTimeout(quiet)
  state.value = answer
}

function onReturn(): void {
  const missing = state.value === 'noExtension' || state.value === 'noProgram'
  if (missing && document.visibilityState === 'visible') void ask('again')
}

onMounted(() => {
  if (phone) return
  void ask('open')
  document.addEventListener('visibilitychange', onReturn)
})

onBeforeUnmount(() => {
  gone = true
  clearTimeout(quiet)
  document.removeEventListener('visibilitychange', onReturn)
})
</script>

<template>
  <span
    v-if="!phone"
    ref="line"
    tabindex="-1"
    role="status"
    data-testid="card-state"
    class="block min-h-[18px] text-[12.5px] leading-[18px]"
    :class="{
      'text-muted-2': state === 'checking',
      'text-green-deep': state === 'ready',
      'text-amber-fg': state === 'noExtension' || state === 'noProgram',
    }"
  >
    <template v-if="state === 'checking'">{{ t('card.checking') }}</template>
    <template v-else-if="state === 'ready'">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" class="mr-1 inline-block align-[-2px]" aria-hidden="true">
        <path d="M5 12.5l4 4 10-11" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      {{ t('card.ready') }}
    </template>
    <template v-else-if="state === 'noExtension' || state === 'noProgram'">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" class="mr-1 inline-block align-[-2px]" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5m0 3h.01" stroke-linecap="round" />
      </svg>
      {{ t(`card.${state}`) }}
      <!-- Above the option's own press target, and a press here is not a press there. -->
      <a
        v-if="state === 'noExtension'"
        :href="WEB_EID_INSTALL_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="relative z-[2] whitespace-nowrap font-semibold text-green-deep hover:underline"
        @click.stop
      >
        {{ t('card.install') }}
      </a>
      <button
        v-else
        type="button"
        class="relative z-[2] whitespace-nowrap font-semibold text-green-deep hover:underline"
        @click.stop="ask('again')"
      >
        {{ t('card.again') }}
      </button>
    </template>
  </span>
</template>
