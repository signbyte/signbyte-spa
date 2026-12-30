<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import WarningIcon from '@/components/WarningIcon.vue'

// The mark beside a file's name in a list of files. `inside`: the file is a
// container, marked for what it holds.
defineProps<{ inside?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <span class="flex items-center gap-1.5 text-[12px] font-semibold text-amber-fg" data-testid="unsigned-file-tag">
    <WarningIcon />
    <span class="min-w-0">{{ inside ? t('unsignedFiles.rowInside') : t('unsignedFiles.row') }}</span>
  </span>
</template>
