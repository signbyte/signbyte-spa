<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import WarningIcon from '@/components/WarningIcon.vue'

// The mark above the preview of a file that not everybody has signed: it stands
// where the person reads. `inside`: the file is a container, marked for what it
// holds.
defineProps<{ inside?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <div
    class="flex items-start gap-2.5 rounded-btn border border-amber-line bg-amber-bg px-3 py-2.5 text-[13px] text-amber-fg"
    data-testid="unsigned-file-strip"
  >
    <WarningIcon class="mt-0.5" />
    <span class="min-w-0">{{ inside ? t('unsignedFiles.stripInside') : t('unsignedFiles.strip') }}</span>
  </div>
</template>
