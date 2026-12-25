<template>
  <DialogFrame @cancel="onClose">
    <div class="root">
      <div class="title">{{ t.remoteEngine }}</div>
      <div class="form-group">
        <div class="note">{{ t.remoteEngineDescription }}</div>
        <div class="label">{{ t.remoteEngineURL }}</div>
        <input
          v-model="url"
          class="text"
          type="url"
          inputmode="url"
          autocapitalize="off"
          autocomplete="off"
          placeholder="https://example.ts.net"
        />
        <div class="label">{{ t.remoteEnginePassphrase }}</div>
        <input v-model="token" class="text" type="password" autocomplete="off" />
        <template v-if="engineNames.length">
          <div class="label">{{ t.usableRemoteEngines }}</div>
          <div v-for="name in engineNames" :key="name" class="engine">{{ name }}</div>
        </template>
      </div>
      <div class="main-buttons">
        <button data-hotkey="Enter" autofocus @click="onConnect">{{ t.connectAndSave }}</button>
        <button v-if="saved" @click="onRemove">{{ t.remove }}</button>
        <button data-hotkey="Escape" @click="onClose">{{ t.close }}</button>
      </div>
    </div>
  </DialogFrame>
</template>

<script setup lang="ts">
import { t } from "@/common/i18n";
import { computed, ref } from "vue";
import DialogFrame from "@/renderer/view/dialog/DialogFrame.vue";
import {
  loadRemoteEngineSettings,
  normalizeRemoteEngineURL,
  saveRemoteEngineSettings,
} from "@/renderer/remote-engine/settings";
import { connectRemoteEngines } from "@/renderer/remote-engine/setup";
import { useErrorStore } from "@/renderer/store/error";
import { useBusyState } from "@/renderer/store/busy";
import { useAppSettings } from "@/renderer/store/settings";

const emit = defineEmits<{
  close: [];
}>();

const busyState = useBusyState();
const saved = ref(loadRemoteEngineSettings());
const url = ref(saved.value?.url || "");
const token = ref(saved.value?.token || "");
const engineNames = computed(() => saved.value?.engines.map((engine) => engine.name) || []);

const onClose = () => {
  emit("close");
};

const onConnect = async () => {
  const normalizedURL = normalizeRemoteEngineURL(url.value);
  if (!normalizedURL) {
    useErrorStore().add(new Error(t.invalidRemoteEngineURL));
    return;
  }
  if (!token.value.trim()) {
    useErrorStore().add(new Error(t.remoteEnginePassphraseRequired));
    return;
  }
  busyState.retain();
  try {
    saved.value = await connectRemoteEngines(
      { url: normalizedURL, token: token.value.trim() },
      useAppSettings().engineTimeoutSeconds,
    );
    url.value = normalizedURL;
  } catch (e) {
    useErrorStore().add(e);
  } finally {
    busyState.release();
  }
};

const onRemove = () => {
  saveRemoteEngineSettings(undefined);
  saved.value = undefined;
  url.value = "";
  token.value = "";
};
</script>

<style scoped>
.root {
  width: min(420px, calc(100vw - 80px));
}
.label {
  text-align: left;
  font-size: 0.8em;
  margin: 10px 0 2px 0;
}
.note {
  text-align: left;
}
.engine {
  text-align: left;
}
.main-buttons button {
  white-space: nowrap;
}
input.text {
  width: 100%;
  box-sizing: border-box;
}
</style>
