<script lang="ts" setup>
import { ref } from 'vue';
import { useUserStore } from '@/stores/user-store';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/use-toast';
import api from '@/api';
import MeasureListing from '@/components/MeasureListing.vue'
import BaseButton from '@/components/ui/BaseButton.vue';
import BaseModal from './ui/BaseModal.vue';
import BaseInput from './ui/BaseInput.vue';

// User store for role checking
const userStore = useUserStore();
const { isAdmin, canWrite } = storeToRefs(userStore);

// Toast notifications
const toast = useToast();

const props = defineProps({piid: Number, section_id: Number, schedule_entry_id: Number, instructor_id:Number, program_id:Number, course_indicator_id:Number, semester_id:Number})

const section_program_id = ref(NaN)

interface Measure {
  id: number
  scheduleEntryId: number
  description: string
  observation: string | null
  recommendedAction: string | null
  rejectionNote: string | null
  studentsMet: number | null
  studentsExceeded: number | null
  studentsBelow: number | null
  createdAt: string
  active: boolean
  deleted: boolean | null
  deletedAt: string | null
  new: boolean | null
  status: "InProgress" | "Complete" | null
  updatedAt: string | null
  version: number | null
}

const viewing_rubric = ref(false)
const indicator_obj = ref({
  id: NaN,
  ind_number: NaN,
  ind_value: NaN,
  ind_description: '',
  evaluation: '',
  student_outcome_id: NaN,
  threshold_percentage: NaN,
  created_at: '',
  is_active: false,
  met_rubric: '',
  exceeds_rubric: '',
  below_rubric: ''
})
const measures = ref<any[]>([])

function close_forms(){
  editing_indicator.value = false
  adding_measure.value = false
}

// Edit indicator modal (admin only)
const editing_indicator = ref(false)
const edit_form_data = ref({
  ind_description: '',
  threshold_percentage: 0
})

// Add measure modal
const adding_measure = ref(false)
const new_measure_form_data = ref({
  description: ''
})

function open_edit_form() {
  edit_form_data.value = {
    ind_description: indicator_obj.value.ind_description,
    threshold_percentage: indicator_obj.value.threshold_percentage
  }
  editing_indicator.value = true
}

async function edit_form_submit() {
  try {
    const updatePayload = {
      description: edit_form_data.value.ind_description,
      thresholdPercentage: edit_form_data.value.threshold_percentage
    }

    await api.put(`/performance-indicators/${props.piid}`, updatePayload);

    // Update local state
    indicator_obj.value.ind_description = edit_form_data.value.ind_description
    indicator_obj.value.threshold_percentage = edit_form_data.value.threshold_percentage

    toast.success('Performance indicator updated successfully');
    close_forms()
  } catch (error) {
    console.error('Error updating performance indicator:', error);
    toast.error('Failed to update performance indicator');
  }
}

async function fetch_section_program_id(){
  try {
    const { data } = await api.get(`/section-program`, {params: {"sectionId": props.section_id, "programId": props.program_id}});
    section_program_id.value = data.data[0].id
  } catch (error) {
    console.error('Error fetching section program id:', error);
  }
}

async function fetch_measures(){
  try {
    measures.value = [];
    if (!Number.isFinite(section_program_id.value)) {
      return;
    }
    const { data: m_data } = await api.get(`/measure`, {params:{"scheduleEntryId": props.schedule_entry_id, "active": true}});
    for (const m_entry of m_data.data){
      const measure_id = m_entry.id;
      let {data: mr_data} = await api.get(`measure-result`, {params: {"measureId": measure_id, "sectionProgramId": section_program_id.value}})
      if (!mr_data.data || mr_data.data.length === 0) {
        try {
          await api.post(`/measure-result`, {
            measureId: measure_id,
            sectionProgramId: section_program_id.value,
            studentsMet: null,
            studentsExceeded: null,
            studentsBelow: null,
            observation: null,
            status: 'InProgress',
            rejectionNote: null
          });
        } catch (createError) {
          console.error('Error creating missing measure result:', createError);
        }
        const created = await api.get(`measure-result`, {params: {"measureId": measure_id, "sectionProgramId": section_program_id.value}});
        mr_data = created.data;
      }
      for (const mr_entry of mr_data.data ?? []){
        measures.value.push({
          id: mr_entry.id,
          measure_id: m_entry.id,
          section_program_id: mr_entry.sectionProgramId,
          schedule_entry_id: m_entry.scheduleEntryId,
          semester_id: m_entry.semesterId,
          measure_description: m_entry.description,
          observation: mr_entry.observation,
          recommended_action: m_entry.recommendedAction,
          met: mr_entry.studentsMet,
          exceeded: mr_entry.studentsExceeded,
          below: mr_entry.studentsBelow,
          created_at: m_entry.createdAt,
          active: mr_entry.active,
          deleted: mr_entry.deleted,
          deleted_at: mr_entry.deleted_at,
          new: mr_entry.new,
          status: mr_entry.status,
          rejection_note: mr_entry.rejectionNote
        })
      }
    }
  } catch (error) {
    console.error('Error fetching or parsing indicator data:', error);
  }
}

async function add_measure(){
  new_measure_form_data.value.description = ''
  adding_measure.value = true
}

async function add_measure_submit(){
  if (!new_measure_form_data.value.description.trim()) {
    toast.error('Description is required');
    return;
  }

  //Define new measure object with description from form
  const new_measure = ref({
    id: null,
    scheduleEntryId: props.schedule_entry_id,
    description: new_measure_form_data.value.description,
    recommendedAction: null,
    active: true
  })

  //POST request to server
  try {
    await api.post(`/measure`, new_measure.value);
    toast.success('Measure created successfully');

    //Close modal and refresh measures
    close_forms()
    fetch_measures()
  } catch (error) {
    console.error('Error creating measure:', error);
    toast.error('Failed to create measure');
  }
}

async function initialize(){
  //Fetch indicator object
  try {
    const { data } = await api.get(`/performance-indicators/${props.piid}`);
    indicator_obj.value = {
      id: data.data.id,
      ind_number: data.data.indicatorNumber,
      ind_value: data.data.indicatorValue,
      ind_description: data.data.description,
      evaluation: data.data.evaluation,
      student_outcome_id: data.data.studentOutcomeId,
      threshold_percentage: data.data.thresholdPercentage,
      created_at: data.data.createdAt,
      is_active: data.data.isActive,
      met_rubric: data.data.metRubric ?? '',
      exceeds_rubric: data.data.exceedsRubric ?? '',
      below_rubric: data.data.belowRubric ?? ''
    }
  } catch (error) {
    console.error('Error fetching or parsing indicator data:', error);
  }

  try{
    await fetch_section_program_id()
  } catch (error) {
    console.error('Error fetching section program id:', error);
    return;
  }

  //Fetch measures
  fetch_measures();
}

initialize()
</script>

<template>
  <div id="indicator-box">
    <div id="title">
      <div class="title-text">
        <span id="pi-label">Performance Indicator: </span>{{ indicator_obj.ind_description }}
      </div>
      <BaseButton variant="secondary" size="sm" class="rubric-btn" @click="viewing_rubric = true">
        View Rubric
      </BaseButton>
    </div>
    <div id="threshold-percent-title">Threshold: <span id="threshold-percent">{{ indicator_obj.threshold_percentage }}%</span></div>
    <MeasureListing
      v-for="measure_obj in measures"
      :key="measure_obj.id"
      :measure_prop="measure_obj"
      :instructor_id="instructor_id"
      :is-admin="canWrite && isAdmin"
      @refresh="fetch_measures"
    />
    <BaseButton v-if="canWrite" variant="primary" @click="add_measure">Add Measure</BaseButton>
  </div>

  <!-- Edit Indicator Modal (Admin Only) -->
  <BaseModal v-model:isOpen="editing_indicator" title="Edit Performance Indicator" size="md" class="form" id="edit-indicator-form">
    <div class="input-grid">
      <BaseInput
        v-model="edit_form_data.ind_description"
        label="Description"
        placeholder="Enter indicator description"
        required
      />
      <BaseInput
        v-model.number="edit_form_data.threshold_percentage"
        label="Threshold Percentage"
        type="number"
        placeholder="Enter threshold percentage"
        required
        min="0"
        max="100"
      />
    </div>
    <div class="modal-actions">
      <BaseButton variant="secondary" @click="close_forms">Cancel</BaseButton>
      <BaseButton variant="primary" @click="edit_form_submit">Save Changes</BaseButton>
    </div>
  </BaseModal>

  <BaseModal v-model:isOpen="viewing_rubric" title="Performance Indicator Rubric" size="md">
    <div class="rubric-block">
      <h4>Exceeds</h4>
      <p>{{ indicator_obj.exceeds_rubric || 'No exceeds rubric provided.' }}</p>
    </div>
    <div class="rubric-block">
      <h4>Met</h4>
      <p>{{ indicator_obj.met_rubric || 'No met rubric provided.' }}</p>
    </div>
    <div class="rubric-block">
      <h4>Below</h4>
      <p>{{ indicator_obj.below_rubric || 'No below rubric provided.' }}</p>
    </div>
  </BaseModal>

  <!-- Add Measure Modal -->
  <BaseModal v-model:isOpen="adding_measure" title="Add New Measure" size="md" class="form" id="add-measure-form">
    <div class="input-grid">
      <BaseInput
        v-model="new_measure_form_data.description"
        label="Measure Description"
        placeholder="Enter measure description"
        required
      />
    </div>
    <div class="modal-actions">
      <BaseButton variant="secondary" @click="close_forms">Cancel</BaseButton>
      <BaseButton variant="primary" @click="add_measure_submit">Create Measure</BaseButton>
    </div>
  </BaseModal>
</template>

<style scoped>
#title {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
}

.title-text {
  flex: 1;
  min-width: 0;
  font-size: 24px;
}

.rubric-btn {
  flex-shrink: 0;
  margin-top: 0.15rem;
  background-color: #6b7280 !important;
  color: #fff !important;
}

.rubric-btn:hover {
  background-color: #4b5563 !important;
}

.rubric-block {
  text-align: left;
  margin-bottom: 1rem;
}

.rubric-block h4 {
  margin: 0 0 0.35rem;
}

.rubric-block p {
  margin: 0;
  white-space: pre-wrap;
}

#pi-label {
  color: green;
}

#threshold-percent-title {
  color: lightgray;
  margin-bottom: 1rem;
}

#indicator-box {
  text-align: left;
}

.modal-actions {
  display: flex;
  gap: 0.75rem;
  justify-content: flex-end;
  margin-top: 1rem;
}

.input-grid {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
</style>
