<script setup lang="ts">
import { S3LinkControllerApi, type LinkResultItem, type ObjectVo, type S3ListResult } from "@/api/generated";
import { axiosInstance, coreApiClient, type Group, type Policy } from "@halo-dev/api-client";
import {
  IconCheckboxCircle,
  IconRefreshLine,
  Toast,
  VButton,
  VCard,
  VEmpty,
  VEntity,
  VEntityContainer,
  VEntityField,
  VFilterBar,
  VFilterDropdown,
  VLoading,
  VModal,
  VPageHeader,
  VPageShell,
  VStatusDot,
  VTag,
  type FilterDropdownItem,
  type FilterDropdownValue,
} from "@halo-dev/components";
import { computed, getCurrentInstance, onMounted, ref, watch } from "vue";
import CarbonChevronDown from "~icons/carbon/chevron-down";
import CarbonFolderDetailsReference from "~icons/carbon/folder-details-reference";
import IconErrorWarning from "~icons/ri/error-warning-line";

const s3LinkControllerApi = new S3LinkControllerApi(undefined, axiosInstance.defaults.baseURL, axiosInstance);

const componentInstance = getCurrentInstance();
const t = (key: string) => {
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore
  if (typeof componentInstance?.proxy?.$t === "function") {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    return componentInstance.proxy.$t(key);
  }
  return key;
};

const selectedFiles = ref<string[]>([]);
const policyName = ref<string>("");
const page = ref(1);
const size = ref(50);
const selectedGroup = ref("");
const policyOptions = ref<{ label: string; value: string; disabled?: boolean }[]>([
  {
    label: "请选择存储策略",
    value: "",
    disabled: true,
  },
]);
const defaultGroup = ref<Group>({
  apiVersion: "",
  kind: "",
  metadata: {
    name: "",
  },
  spec: {
    displayName: t("core.attachment.common.text.ungrouped"),
  },
});
// update when fetch first page
const filePrefix = ref<string>("");
// update when user input
const filePrefixBind = ref<string>("");
const s3Objects = ref<S3ListResult>({
  objects: [],
  hasMore: false,
  currentToken: "",
  nextToken: "",
  currentContinuationObject: "",
  nextContinuationObject: "",
});
const customGroups = ref<Group[]>([]);
// view state
const isFetching = ref(false);
const isShowModal = ref(false);
const isLinking = ref(false);
const isFetchingPolicies = ref(true);

const linkTips = ref("");
const linkFailedTable = ref<LinkResultItem[]>([]);
const linkedStatusOptions: FilterDropdownItem[] = [{ label: "未关联", value: true }];
const pageSizeOptions = [20, 50, 100, 200];

// action state
const checkedAll = ref(false);
const selectedLinkedStatusItem = ref<FilterDropdownValue | undefined>(undefined);
const unlinkedFilter = computed(() => (selectedLinkedStatusItem.value === true ? true : undefined));

const emptyTips = computed(() => {
  if (isFetchingPolicies.value) {
    return "正在加载存储策略";
  }
  if (policyOptions.value.length <= 1) {
    return "没有可用的存储策略，请前往【附件】添加S3存储策略";
  }
  if (!policyName.value) {
    return "请在左上方选择存储策略";
  }
  return "该存储策略的 桶/文件夹 下没有文件";
});

const handleCheckAllChange = (e: Event) => {
  const { checked } = e.target as HTMLInputElement;

  if (checked) {
    selectedFiles.value =
      s3Objects.value.objects
        ?.filter((file) => !file.isLinked)
        .map((file) => {
          return file.key || "";
        }) || [];
  } else {
    selectedFiles.value.length = 0;
    checkedAll.value = false;
  }
};

const fetchPolicies = async () => {
  try {
    const { status, data } = await s3LinkControllerApi.listS3Policies();
    if (status === 200) {
      policyOptions.value = [
        {
          label: "请选择存储策略",
          value: "",
          disabled: true,
        },
      ];
      data.forEach((policy: Policy) => {
        policyOptions.value.push({
          label: policy.spec.displayName,
          value: policy.metadata.name,
          disabled: false,
        });
      });
    }
  } catch (error) {
    console.error(error);
  }
  isFetchingPolicies.value = false;
};

const changeNextTokenAndObject = () => {
  s3Objects.value.currentToken = s3Objects.value.nextToken;
  s3Objects.value.currentContinuationObject = s3Objects.value.nextContinuationObject;
  s3Objects.value.nextToken = "";
  s3Objects.value.nextContinuationObject = "";
};

const clearTokenAndObject = () => {
  s3Objects.value.currentToken = "";
  s3Objects.value.currentContinuationObject = "";
  s3Objects.value.nextToken = "";
  s3Objects.value.nextContinuationObject = "";
};

// filePrefix will not be updated from user input
// if you want to update filePrefix, please call `handleFirstPage`
const fetchObjects = async () => {
  if (!policyName.value) {
    return;
  }
  isFetching.value = true;
  s3Objects.value.objects = [];
  try {
    const { status, data } = await s3LinkControllerApi.listObjects({
      policyName: policyName.value,
      pageSize: size.value,
      continuationToken: s3Objects.value.currentToken,
      continuationObject: s3Objects.value.currentContinuationObject,
      unlinked: unlinkedFilter.value,
      filePrefix: filePrefix.value,
    });
    if (status === 200) {
      s3Objects.value = data;
      if (s3Objects.value.objects?.length === 0 && s3Objects.value.hasMore && s3Objects.value.nextToken) {
        changeNextTokenAndObject();
        await fetchObjects();
      } else if (s3Objects.value.objects?.length === 0 && !s3Objects.value.hasMore && page.value > 1) {
        page.value = 1;
        clearTokenAndObject();
        await fetchObjects();
        Toast.warning("最后一页为空，已返回第一页");
      }
    }
  } catch (error) {
    console.error(error);
  }
  selectedFiles.value.length = 0;
  checkedAll.value = false;
  isFetching.value = false;
};

const checkSelection = (file: ObjectVo) => {
  return selectedFiles.value.includes(file.key || "");
};

const handleLink = async () => {
  isLinking.value = true;
  isShowModal.value = true;
  linkTips.value = `正在关联${selectedFiles.value.length}个文件`;
  linkFailedTable.value = [];
  const linkResult = await s3LinkControllerApi.addAttachmentRecord({
    linkRequest: {
      policyName: policyName.value,
      objectKeys: selectedFiles.value,
      groupName: selectedGroup.value,
    },
  });
  const items = linkResult.data.items || [];
  const successCount = items.filter((item) => item.success).length;
  const failedCount = items.filter((item) => !item.success).length;
  linkTips.value = `关联成功${successCount}个文件，关联失败${failedCount}个文件`;

  if (failedCount > 0) {
    linkFailedTable.value = items.filter((item) => !item.success);
  }
  isLinking.value = false;
};

const selectOneAndLink = (file: ObjectVo) => {
  selectedFiles.value = [file.key || ""];
  handleLink();
};

const handleNextPage = () => {
  if (!policyName.value || !s3Objects.value.hasMore) {
    return;
  }
  isFetching.value = true;
  page.value += 1;
  changeNextTokenAndObject();
  fetchObjects();
};

const handleFirstPage = () => {
  if (!policyName.value) {
    return;
  }
  isFetching.value = true;
  page.value = 1;
  clearTokenAndObject();
  filePrefix.value = filePrefixBind.value;
  fetchObjects();
};

const handleModalClosed = () => {
  fetchObjects();
};

const fetchCustomGroups = async () => {
  const { status, data } = await coreApiClient.storage.group.listGroup({
    labelSelector: ["!halo.run/hidden"],
    sort: ["metadata.creationTimestamp,asc"],
  });
  if (status === 200) {
    customGroups.value = data.items;
  }
};

onMounted(() => {
  fetchPolicies();
  fetchCustomGroups();
});

watch(selectedFiles, (newValue) => {
  checkedAll.value =
    s3Objects.value.objects?.filter((file) => !file.isLinked).filter((file) => !newValue.includes(file.key || ""))
      .length === 0 && s3Objects.value.objects?.length !== 0;
});

watch(selectedLinkedStatusItem, handleFirstPage);
</script>

<template>
  <VPageShell>
    <template #header>
      <VPageHeader title="关联S3文件">
        <template #icon>
          <CarbonFolderDetailsReference class=":uno: size-control-icon-md" />
        </template>
      </VPageHeader>
    </template>
    <VCard flush>
      <template #toolbar>
        <div class=":uno: flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div class=":uno: flex flex-wrap gap-2 min-w-0 items-center">
            <input
              v-model="checkedAll"
              type="checkbox"
              class=":uno: disabled:opacity-disabled accent-primary size-control-icon-sm cursor-pointer"
              aria-label="全选"
              :disabled="!s3Objects.objects?.length || isFetching"
              @change="handleCheckAllChange"
            />
            <div class=":uno: flex-1 min-w-0 relative sm:flex-none sm:w-48">
              <div
                class=":uno: pr-control-x-sm border border-input rounded-base border-solid bg-surface flex gap-1 h-control-md transition-all items-center overflow-hidden focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30"
              >
                <select
                  id="policyChoose"
                  v-model="policyName"
                  class=":uno: text-control-md text-foreground py-0 pl-control-x-md pr-0 appearance-none outline-none bg-transparent flex-1 h-full min-w-0 cursor-pointer bg-none"
                  aria-label="存储策略"
                  @change="handleFirstPage"
                >
                  <option
                    v-for="option in policyOptions"
                    :key="option.value"
                    :value="option.value"
                    :disabled="option.disabled"
                  >
                    {{ option.label }}
                  </option>
                </select>
                <CarbonChevronDown
                  class=":uno: text-foreground-muted flex-none size-control-icon-sm pointer-events-none"
                />
              </div>
            </div>
            <IconErrorWarning v-if="!policyName" class=":uno: text-danger shrink-0 size-control-icon-md" />
            <SearchInput
              v-if="policyName"
              v-model="filePrefixBind"
              placeholder="请输入文件名前缀搜索"
              @update:model-value="handleFirstPage"
            ></SearchInput>
            <VButton v-if="selectedFiles.length" color="primary" @click="handleLink">关联</VButton>
          </div>
          <div class=":uno: flex flex-wrap gap-2 items-center">
            <VFilterBar>
              <VFilterDropdown
                v-model="selectedLinkedStatusItem"
                :label="t('core.common.filters.labels.status')"
                :options="linkedStatusOptions"
                show-clear-option
                clear-label="全部"
              />
            </VFilterBar>
            <VButton
              :label="t('core.common.buttons.refresh')"
              variant="ghost"
              shape="circle"
              size="sm"
              :loading="isFetching"
              @click="fetchObjects()"
            >
              <template #icon>
                <IconRefreshLine />
              </template>
            </VButton>
          </div>
        </div>
      </template>

      <VLoading v-if="isFetching" />

      <Transition v-else-if="!s3Objects.objects?.length" appear name="fade">
        <VEmpty message="空空如也" :title="emptyTips"> </VEmpty>
      </Transition>

      <Transition v-else appear name="fade">
        <div class=":uno: h-full w-full box-border">
          <div class=":uno: px-4 pt-2">
            <span class=":uno: text-sm text-foreground-muted mb-1 ml-1 block">关联后所加入的分组</span>
            <div
              class=":uno: mb-5 gap-x-2 gap-y-3 grid grid-cols-1 2xl:grid-cols-6 lg:grid-cols-4 md:grid-cols-3 sm:grid-cols-2"
            >
              <button
                v-for="(group, index) in [defaultGroup, ...customGroups]"
                :key="index"
                type="button"
                class=":uno: text-sm text-foreground font-medium px-3 py-2.5 text-left border border-border rounded-base inline-flex gap-2 h-full w-full items-center"
                :class="
                  group.metadata.name === selectedGroup
                    ? ':uno: bg-surface-selected'
                    : ':uno: bg-surface hover:bg-surface-hover'
                "
                @click="selectedGroup = group.metadata.name"
              >
                <div class=":uno: inline-flex flex-1 gap-x-2 min-w-0 break-all items-center">
                  <slot name="text">
                    {{ group?.spec.displayName }}
                  </slot>
                  <VStatusDot
                    v-if="group?.metadata.deletionTimestamp"
                    color="warning"
                    animate
                    :label="t('core.common.status.deleting')"
                  />
                </div>
                <div class=":uno: flex-none">
                  <IconCheckboxCircle
                    v-if="group.metadata.name === selectedGroup"
                    class=":uno: text-primary size-control-icon-md"
                  />
                </div>
              </button>
            </div>
          </div>
          <VEntityContainer>
            <VEntity v-for="(file, index) in s3Objects.objects" :key="index" :is-selected="checkSelection(file)">
              <template #checkbox>
                <input
                  v-model="selectedFiles"
                  :value="file.key || ''"
                  :disabled="file.isLinked"
                  type="checkbox"
                  class=":uno: disabled:opacity-disabled accent-primary size-control-icon-sm cursor-pointer"
                />
              </template>
              <template #start>
                <VEntityField>
                  <template #description>
                    <AttachmentFileTypeIcon
                      :display-ext="false"
                      :file-name="file.displayName || ''"
                      :width="8"
                      :height="8"
                    />
                  </template>
                </VEntityField>
                <VEntityField :title="file.displayName || ''" :description="file.key || ''" />
              </template>
              <template #end>
                <VEntityField>
                  <template #description>
                    <VTag :color="file.isLinked ? 'neutral' : 'primary'" variant="soft" size="sm">
                      {{ file.isLinked ? "已关联" : "未关联" }}
                    </VTag>
                  </template>
                </VEntityField>
                <VEntityField>
                  <template #description>
                    <VButton size="sm" :disabled="file.isLinked || false" @click="selectOneAndLink(file)">
                      关联
                    </VButton>
                  </template>
                </VEntityField>
              </template>
            </VEntity>
          </VEntityContainer>
        </div>
      </Transition>

      <template #footer>
        <div class=":uno: flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div class=":uno: flex flex-wrap gap-x-5 gap-y-1 items-center">
            <span class=":uno: text-xs text-foreground-muted">共 {{ s3Objects.objects?.length }} 项数据</span>
            <span class=":uno: text-xs text-foreground-muted hidden md:inline"
              >已自动过滤文件夹对象，页面实际显示数量少为正常现象</span
            >
          </div>
          <div class=":uno: flex flex-wrap gap-3 items-center">
            <div class=":uno: flex flex-wrap gap-2 items-center">
              <VButton size="sm" :disabled="!policyName" @click="handleFirstPage">返回第一页</VButton>

              <span class=":uno: text-sm text-foreground-muted whitespace-nowrap">第 {{ page }} 页</span>

              <VButton
                size="sm"
                :disabled="!s3Objects.hasMore || isFetching || !policyName"
                @click="handleNextPage"
              >
                下一页
              </VButton>
            </div>
            <div class=":uno: inline-flex gap-2 items-center">
              <div
                class=":uno: pr-control-x-sm border border-input rounded-base border-solid bg-surface inline-flex gap-1 h-control-sm transition-all items-center overflow-hidden focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30"
              >
                <select
                  v-model.number="size"
                  class=":uno: text-control-sm text-foreground py-0 pl-control-x-sm pr-0 appearance-none outline-none bg-transparent h-full cursor-pointer bg-none"
                  aria-label="每页条数"
                  @change="handleFirstPage"
                >
                  <option v-for="sizeOption in pageSizeOptions" :key="sizeOption" :value="sizeOption">
                    {{ sizeOption }}
                  </option>
                </select>
                <CarbonChevronDown
                  class=":uno: text-foreground-muted flex-none size-control-icon-xs pointer-events-none"
                />
              </div>
              <span class=":uno: text-sm text-foreground-muted">条/页</span>
            </div>
          </div>
        </div>
      </template>
    </VCard>
  </VPageShell>
  <VModal
    v-model:visible="isShowModal"
    :fullscreen="false"
    title="关联结果"
    width="min(500px, 100%)"
    :mount-to-body="true"
    @close="handleModalClosed"
  >
    <template #footer>
      <VButton :loading="isLinking" color="primary" @click="isShowModal = false">确定</VButton>
    </template>
    <div class=":uno: flex flex-col">
      {{ linkTips }}
      <div v-if="linkFailedTable.length != 0" class=":uno: mt-3 overflow-x-auto">
        <table class=":uno: text-sm text-left w-full border-collapse">
          <thead>
            <tr>
              <th class=":uno: font-medium px-3 py-2 border border-border">失败对象</th>
              <th class=":uno: font-medium px-3 py-2 border border-border">失败原因</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="failedInfo in linkFailedTable" :key="failedInfo.objectKey">
              <td class=":uno: px-3 py-2 border border-border break-all">
                {{ failedInfo.objectKey }}
              </td>
              <td class=":uno: px-3 py-2 border border-border break-all">
                {{ failedInfo.message }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </VModal>
</template>
