<template>
  <div>
    <dialog
      v-if="!isInitialPositionMenuVisible && !isGameMenuVisible && !isRemoteEngineDialogVisible"
      ref="dialog"
      class="menu"
      :class="{ mobile: isMobile }"
      @close="onClose"
    >
      <div class="group">
        <button data-hotkey="Escape" class="close" @click="onBack">
          <Icon :icon="page === Page.MAIN ? IconType.CLOSE : IconType.BACK" />
          <div class="label">{{ isMobile && page === Page.MAIN ? t.close : t.back }}</div>
        </button>
      </div>
      <template v-if="isMobile">
        <div v-if="page !== Page.MAIN" class="page-title">{{ pageTitle }}</div>
        <div v-if="page === Page.MAIN" class="group">
          <button v-if="states.game" @click="onGame">
            <Icon :icon="IconType.GAME" />
            <div class="label">{{ t.game }}</div>
          </button>
          <button v-if="states.stopGame" class="close" @click="onStopGame">
            <Icon :icon="IconType.STOP" />
            <div class="label">{{ t.stopGame }}</div>
          </button>
          <template v-if="buildProfile.features.mobileResearch">
            <button v-if="states.research" @click="onResearch">
              <Icon :icon="IconType.RESEARCH" />
              <div class="label">{{ t.research }}</div>
            </button>
            <button v-else class="close" @click="onStopResearch">
              <Icon :icon="IconType.STOP" />
              <div class="label">{{ t.endResearch }}</div>
            </button>
          </template>
          <template v-if="buildProfile.features.mobileMateSearch">
            <button v-if="states.mateSearch" @click="onMateSearch">
              <Icon :icon="IconType.MATE_SEARCH" />
              <div class="label">{{ t.mateSearch }}</div>
            </button>
            <button v-if="states.stopMateSearch" class="close" @click="onStopMateSearch">
              <Icon :icon="IconType.END" />
              <div class="label">{{ t.stopMateSearch }}</div>
            </button>
          </template>
          <button @click="onFlip">
            <Icon :icon="IconType.FLIP" />
            <div class="label">{{ t.flipBoard }}</div>
          </button>
          <button :disabled="!states.newFile" @click="onNewFile">
            <Icon :icon="IconType.FILE" />
            <div class="label">{{ t.clear }}</div>
          </button>
          <button :disabled="!states.open" @click="onOpen">
            <Icon :icon="IconType.OPEN" />
            <div class="label">{{ t.open }}</div>
          </button>
          <button :disabled="!states.paste" @click="onPaste">
            <Icon :icon="IconType.PASTE" />
            <div class="label">{{ t.paste }}</div>
          </button>
          <button :disabled="!states.saveAs" class="submenu" @click="page = Page.SAVE">
            <Icon :icon="IconType.SAVE" />
            <div class="label">{{ t.save }}</div>
          </button>
          <button class="submenu" @click="page = Page.COPY">
            <Icon :icon="IconType.COPY" />
            <div class="label">{{ t.copy }}</div>
          </button>
          <button :disabled="!states.others" class="submenu" @click="page = Page.OTHERS">
            <Icon :icon="IconType.NOTE" />
            <div class="label">{{ t.others }}</div>
          </button>
          <button class="submenu" @click="page = Page.SETTINGS">
            <Icon :icon="IconType.SETTINGS" />
            <div class="label">{{ t.settings }}</div>
          </button>
        </div>
        <div v-else-if="page === Page.SAVE" class="group">
          <button
            v-for="format of saveFormats"
            :key="format"
            :disabled="!states.saveAs"
            @click="onSaveForWeb(format)"
          >
            <Icon :icon="IconType.SAVE" />
            <div class="label">{{ format }}</div>
          </button>
        </div>
        <div v-else-if="page === Page.COPY" class="group">
          <button v-for="item of copyItems" :key="item.label" @click="item.onClick">
            <Icon :icon="IconType.COPY" />
            <div class="label">{{ item.label }}</div>
          </button>
        </div>
        <div v-else-if="page === Page.OTHERS" class="group">
          <button :disabled="!states.setupPosition" @click="onSetupPosition">
            <Icon :icon="IconType.EDIT" />
            <div class="label">{{ t.setupPosition }}</div>
          </button>
          <button :disabled="!states.share" @click="onShare">
            <Icon :icon="IconType.SHARE" />
            <div class="label">{{ t.share }}</div>
          </button>
          <button :disabled="!states.nextMoveQuiz" @click="onOpenNextMoveCollection">
            <Icon :icon="IconType.QUIZ" />
            <div class="label">{{ t.nextMoveProblemCollection }}</div>
          </button>
        </div>
        <div v-else-if="page === Page.SETTINGS" class="group">
          <button @click="onAppSettings">
            <Icon :icon="IconType.SETTINGS" />
            <div class="label">{{ t.appSettings }}</div>
          </button>
          <button v-if="showRemoteEngine" :disabled="!states.remoteEngine" @click="onRemoteEngine">
            <Icon :icon="IconType.INTERNET" />
            <div class="label">{{ t.remoteEngine }}</div>
          </button>
          <button @click="openCopyright">
            <Icon :icon="IconType.LICENSE" />
            <div class="label">{{ t.license }}</div>
          </button>
        </div>
      </template>
      <template v-else>
        <div class="group">
          <button :disabled="!states.newFile" @click="onNewFile">
            <Icon :icon="IconType.FILE" />
            <div class="label">{{ t.clear }}</div>
          </button>
          <button :disabled="!states.open" @click="onOpen">
            <Icon :icon="IconType.OPEN" />
            <div class="label">{{ t.open }}</div>
          </button>
          <button v-if="isNative()" :disabled="!states.save" @click="onSave">
            <Icon :icon="IconType.SAVE" />
            <div class="label">{{ t.saveOverwrite }}</div>
          </button>
          <button v-if="isNative()" :disabled="!states.saveAs" @click="onSaveAs">
            <Icon :icon="IconType.SAVE_AS" />
            <div class="label">{{ t.saveAs }}</div>
          </button>
          <template v-if="!isNative()">
            <button
              v-for="format of saveFormats"
              :key="format"
              :disabled="!states.saveAs"
              @click="onSaveForWeb(format)"
            >
              <Icon :icon="IconType.SAVE" />
              <div class="label">{{ format }}</div>
            </button>
          </template>
          <button v-if="isNative()" :disabled="!states.history" @click="onHistory">
            <Icon :icon="IconType.HISTORY" />
            <div class="label">{{ t.history }}</div>
          </button>
          <button v-if="isNative()" :disabled="!states.loadRemoteFile" @click="onLoadRemoteFile">
            <Icon :icon="IconType.INTERNET" />
            <div class="label">{{ t.loadRecordFromWeb }}</div>
          </button>
          <button :disabled="!states.share" @click="onShare">
            <Icon :icon="IconType.SHARE" />
            <div class="label">{{ t.share }}</div>
          </button>
          <button :disabled="!states.exportImage" @click="onExportImage">
            <Icon :icon="IconType.GRID" />
            <div class="label">{{ t.positionImage }}</div>
          </button>
          <button v-if="isNative()" :disabled="!states.batchConversion" @click="onBatchConversion">
            <Icon :icon="IconType.BATCH" />
            <div class="label">{{ t.batchConversion }}</div>
          </button>
          <button :disabled="!states.nextMoveQuiz" @click="onOpenNextMoveCollection">
            <Icon :icon="IconType.QUIZ" />
            <div class="label">{{ t.nextMoveProblemCollection }}</div>
          </button>
          <button v-if="isNative()" @click="onOpenAutoSaveDirectory">
            <Icon :icon="IconType.OPEN_FOLDER" />
            <div class="label">{{ t.openAutoSaveDirectory }}</div>
          </button>
        </div>
        <div class="group">
          <button v-for="item of copyItems" :key="item.label" @click="item.onClick">
            <Icon :icon="IconType.COPY" />
            <div class="label">{{ item.label }}</div>
          </button>
          <button :disabled="!states.paste" @click="onPaste">
            <Icon :icon="IconType.PASTE" />
            <div class="label">{{ t.paste }}</div>
          </button>
        </div>
        <div v-if="showRemoteEngine" class="group">
          <button :disabled="!states.remoteEngine" @click="onRemoteEngine">
            <Icon :icon="IconType.INTERNET" />
            <div class="label">{{ t.remoteEngine }}</div>
          </button>
        </div>
        <div v-if="!isNative()" class="group">
          <button @click="openCopyright">
            <Icon :icon="IconType.LICENSE" />
            <div class="label">{{ t.license }}</div>
          </button>
        </div>
      </template>
    </dialog>
    <InitialPositionMenu
      v-if="isInitialPositionMenuVisible"
      @select="onSelectInitialPosition"
      @close="isInitialPositionMenuVisible = false"
    />
    <MobileGameDialog v-if="isGameMenuVisible" @close="emit('close')" />
    <RemoteEngineDialog v-if="isRemoteEngineDialogVisible" @close="emit('close')" />
  </div>
</template>

<script setup lang="ts">
import { t } from "@/common/i18n";
import { showModalDialog } from "@/renderer/helpers/dialog.js";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import Icon from "@/renderer/view/primitive/Icon.vue";
import { IconType } from "@/renderer/assets/icons";
import { useStore } from "@/renderer/store";
import { AppState, ResearchState } from "@/common/control/state.js";
import api, { isMobileWebApp, isNative } from "@/renderer/ipc/api";
import { useAppSettings } from "@/renderer/store/settings";
import { installHotKeyForDialog, uninstallHotKeyForDialog } from "@/renderer/devices/hotkey";
import { openCopyright } from "@/renderer/helpers/copyright";
import { RecordFileFormat } from "@/common/file/record";
import InitialPositionMenu from "@/renderer/view/menu/InitialPositionMenu.vue";
import MobileGameDialog from "@/renderer/view/dialog/MobileGameDialog.vue";
import RemoteEngineDialog from "@/renderer/view/dialog/RemoteEngineDialog.vue";
import { buildProfile } from "virtual:shogihome/build-profile";

// スマホでは項目が多くて探しにくいため、使う頻度の低いものを 1 段下のページに分ける。
enum Page {
  MAIN,
  SAVE,
  COPY,
  OTHERS,
  SETTINGS,
}

const saveFormats = [
  RecordFileFormat.KIF,
  RecordFileFormat.KIFU,
  RecordFileFormat.KI2,
  RecordFileFormat.KI2U,
  RecordFileFormat.CSA,
  RecordFileFormat.JKF,
];

const emit = defineEmits<{
  close: [];
}>();

const store = useStore();
const dialog = ref<HTMLDialogElement | null>(null);
const isMobile = isMobileWebApp();
const page = ref(Page.MAIN);
const isInitialPositionMenuVisible = ref(false);
const isGameMenuVisible = ref(false);
const isRemoteEngineDialogVisible = ref(false);
const showRemoteEngine = !isNative() && buildProfile.features.remoteEngine;
const onClose = () => {
  emit("close");
};
const onBack = () => {
  if (page.value === Page.MAIN) {
    onClose();
  } else {
    page.value = Page.MAIN;
  }
};
const pageTitle = computed(() => {
  switch (page.value) {
    case Page.SAVE:
      return t.save;
    case Page.COPY:
      return t.copy;
    case Page.OTHERS:
      return t.others;
    case Page.SETTINGS:
      return t.settings;
    default:
      return "";
  }
});
// 初期局面の選択から戻ると dialog 要素が作り直されるため、要素が変わるたびに開き直す。
watch(
  dialog,
  (elem, old) => {
    if (old) {
      uninstallHotKeyForDialog(old);
    }
    if (elem) {
      showModalDialog(elem, onBack);
      installHotKeyForDialog(elem);
    }
  },
  { flush: "post" },
);
onBeforeUnmount(() => {
  if (dialog.value) {
    uninstallHotKeyForDialog(dialog.value);
  }
});
const onFlip = () => {
  useAppSettings().flipBoard();
  emit("close");
};
const onGame = () => {
  isGameMenuVisible.value = true;
};
const onStopGame = () => {
  store.stopGame();
  emit("close");
};
const onResearch = () => {
  store.showResearchDialog();
  emit("close");
};
const onStopResearch = () => {
  store.stopResearch();
  emit("close");
};
const onMateSearch = () => {
  store.showMateSearchDialog();
  emit("close");
};
const onStopMateSearch = () => {
  store.stopMateSearch();
  emit("close");
};
const onNewFile = () => {
  if (isMobile) {
    isInitialPositionMenuVisible.value = true;
  } else {
    store.resetRecord();
    emit("close");
  }
};
const onSelectInitialPosition = (sfen: string) => {
  store.initializePositionBySFEN(sfen);
  emit("close");
};
const onSetupPosition = () => {
  store.showPositionEditingDialog();
  emit("close");
};
const onOpen = () => {
  store.openRecord();
  emit("close");
};
const onSave = () => {
  store.saveRecord({ overwrite: true });
  emit("close");
};
const onSaveAs = () => {
  store.saveRecord();
  emit("close");
};
const onSaveForWeb = (format: RecordFileFormat) => {
  store.saveRecord({ format });
  emit("close");
};
const onHistory = () => {
  store.showRecordFileHistoryDialog();
  emit("close");
};
const onLoadRemoteFile = () => {
  store.showLoadRemoteFileDialog();
  emit("close");
};
const onShare = () => {
  store.showShareDialog();
  emit("close");
};
const onBatchConversion = () => {
  store.showBatchConversionDialog();
  emit("close");
};
const onOpenNextMoveCollection = () => {
  store.openNextMoveQuiz();
  emit("close");
};
const onExportImage = () => {
  store.showExportBoardImageDialog();
  emit("close");
};
const onOpenAutoSaveDirectory = async () => {
  const gameSettings = await api.loadGameSettings();
  api.openExplorer(gameSettings.autoSaveDirectory);
  emit("close");
};
const onCopyKIF = () => {
  store.copyRecordKIF();
  emit("close");
};
const onCopyKI2 = () => {
  store.copyRecordKI2();
  emit("close");
};
const onCopyCSA = () => {
  store.copyRecordCSA();
  emit("close");
};
const onCopyJKF = () => {
  store.copyRecordJKF();
  emit("close");
};
const onCopyUSI = () => {
  store.copyRecordUSI("all");
  emit("close");
};
const onCopyUSEN = () => {
  store.copyRecordUSEN();
  emit("close");
};
const onCopySFEN = () => {
  store.copyBoardSFEN();
  emit("close");
};
const onCopyBOD = () => {
  store.copyBoardBOD();
  emit("close");
};
const copyItems = [
  { label: t.copyAsKIF, onClick: onCopyKIF },
  { label: t.copyAsKI2, onClick: onCopyKI2 },
  { label: t.copyAsCSA, onClick: onCopyCSA },
  { label: t.copyAsJKF, onClick: onCopyJKF },
  { label: t.copyAsUSI, onClick: onCopyUSI },
  { label: t.copyAsUSEN, onClick: onCopyUSEN },
  { label: t.copyAsSFEN, onClick: onCopySFEN },
  { label: t.copyAsBOD, onClick: onCopyBOD },
];
const onPaste = () => {
  store.showPasteDialog();
  emit("close");
};
const onAppSettings = () => {
  store.showAppSettingsDialog();
  emit("close");
};
const onRemoteEngine = () => {
  isRemoteEngineDialogVisible.value = true;
};
const states = computed(() => {
  return {
    game: store.appState === AppState.NORMAL,
    stopGame: store.appState === AppState.GAME,
    research: store.researchState === ResearchState.IDLE,
    mateSearch: store.appState === AppState.NORMAL,
    stopMateSearch: store.appState === AppState.MATE_SEARCH,
    newFile: store.appState === AppState.NORMAL,
    setupPosition: store.appState === AppState.NORMAL,
    open: store.appState === AppState.NORMAL,
    save: store.appState === AppState.NORMAL,
    saveAs: store.appState === AppState.NORMAL,
    history: store.appState === AppState.NORMAL,
    loadRemoteFile: store.appState === AppState.NORMAL,
    others: store.appState === AppState.NORMAL,
    share: store.appState === AppState.NORMAL,
    batchConversion: store.appState === AppState.NORMAL,
    nextMoveQuiz: store.appState === AppState.NORMAL,
    exportImage: store.appState === AppState.NORMAL,
    paste: store.appState === AppState.NORMAL,
    // 接続を確かめるとエンジンを使っている側が切断されるため、使用中は開かせない。
    remoteEngine: store.appState === AppState.NORMAL && store.researchState === ResearchState.IDLE,
  };
});
</script>

<style scoped>
.mobile .group {
  margin: 8px 0px 8px 0px;
}
.mobile button {
  margin: 6px;
}
.mobile .submenu .label::after {
  content: " ›";
}
.page-title {
  align-self: center;
  padding: 2px 20px 2px 20px;
  border-radius: 5px;
  font-weight: bold;
  color: var(--dialog-color);
  background-color: var(--dialog-bg-color);
}
</style>
