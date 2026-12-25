<template>
  <div v-if="store.problems.length" class="remote-engine-status" role="status">
    <div v-for="problem in store.problems" :key="problem.id" class="problem">
      <div v-if="problem.reason === undefined">{{ t.reconnectingToRemoteEngine }}</div>
      <template v-else>
        <div>
          <div>{{ t.remoteEngineDisconnected }}</div>
          <div class="reason">{{ problem.reason }}</div>
        </div>
        <button class="retry" @click="problem.retry()">{{ t.reconnect }}</button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "@/common/i18n";
import { useRemoteEngineStore } from "@/renderer/store/remote_engine";

const store = useRemoteEngineStore();
</script>

<style scoped>
.remote-engine-status {
  position: fixed;
  top: calc(env(safe-area-inset-top) + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 999999;
  width: max-content;
  max-width: calc(100vw - 32px);
}
.problem {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 2px solid var(--info-dialog-border-color);
  color: var(--info-dialog-color);
  background-color: var(--info-dialog-bg-color);
  box-shadow: 0 4px 12px var(--shadow-color);
  text-align: left;
  font-size: 0.9rem;
}
.reason {
  font-size: 0.8rem;
}
.retry {
  flex-shrink: 0;
}
</style>
