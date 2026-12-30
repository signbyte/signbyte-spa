<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import WarningIcon from '@/components/WarningIcon.vue'
import { partMarked, shownName } from '@/lib/unsigned-files'

// The question asked before a person signs a container holding files that not
// everybody has signed. It stands where the button that was pressed stood; giving
// the focus back on cancel is the host's part. The question itself takes the focus,
// not a button: a press or a held Enter that opened it must not also answer it
// unread. Tab then reaches the confirming button first. `inside` names those of the
// files that are containers, marked for what they hold.
const props = defineProps<{ files: string[]; inside?: string[]; label: string }>()
defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useI18n()

const parts = computed(() => partMarked(props.files, props.inside))
const listed = (names: string[]) => names.map(shownName).join(', ')

const textId = useId()
const box = ref<HTMLElement | null>(null)
onMounted(() => box.value?.focus())
</script>

<template>
  <div
    ref="box"
    tabindex="-1"
    class="rounded-btn border border-amber-line bg-amber-bg p-3.5 focus:outline-none"
    role="alertdialog"
    :aria-label="label"
    :aria-describedby="textId"
    data-testid="confirm-unsigned-files"
    @keydown.esc="$emit('cancel')"
  >
    <p class="flex items-start gap-2.5 text-[13.5px] text-amber-fg">
      <WarningIcon class="mt-0.5" />
      <span :id="textId" class="min-w-0 wrap-anywhere">
        <span v-if="parts.own.length" class="block">
          {{ t('unsignedFiles.ask', { files: listed(parts.own) }, parts.own.length) }}
        </span>
        <span v-if="parts.inside.length" class="block" :class="{ 'mt-1.5': parts.own.length }">
          {{ t('unsignedFiles.askInside', { files: listed(parts.inside) }, parts.inside.length) }}
        </span>
      </span>
    </p>
    <div class="mt-3 flex flex-wrap gap-2">
      <Button
        size="sm"
        class="h-auto min-h-9 flex-auto whitespace-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-green"
        data-testid="confirm-unsigned-yes"
        @click="$emit('confirm')"
      >
        {{ t('unsignedFiles.yes') }}
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="h-auto min-h-9 flex-auto"
        data-testid="confirm-unsigned-no"
        @click="$emit('cancel')"
      >
        {{ t('unsignedFiles.no') }}
      </Button>
    </div>
  </div>
</template>
