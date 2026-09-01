//! Vyoma's durable travel-agent recourse control flow.
//!
//! The contract accepts opaque references and SHA-256 commitments only. It pauses
//! before a traveler remedy is released and persists that checkpoint on WeilChain.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use weil_macros::{WeilType, constructor, mutate, query, smart_contract};
use weil_rs::{
    ai::agents::models::Model,
    collections::{WeilId, map::WeilMap},
};

const MAX_CONTEXT_SIZE: usize = 64;
const MAX_KEY_COMPONENT_SIZE: usize = 128;

#[derive(Debug, Clone, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize, Hash, WeilType)]
pub enum TravelRecourseStep {
    TravelCaseSnapshot,
    ItineraryAuthorityAssessment,
    TravelerRemedyAuthority,
    ProviderResolution,
}

#[derive(Debug, Clone, Eq, PartialEq, Serialize, Deserialize)]
pub enum RunStatus {
    Continue,
    Failed,
    Pending,
    Done,
}

#[derive(Debug, Clone, Eq, PartialEq, Serialize, Deserialize)]
pub struct PromptPlan {
    pub prompts: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutionContext {
    pub step: Option<TravelRecourseStep>,
    pub answers: Vec<String>,
    pub prompt_plan: PromptPlan,
    pub model: Model,
    pub model_key: Option<String>,
    pub context: BTreeMap<String, String>,
}

trait VyomaRecourseStepAgentContract {
    fn new() -> Result<Self, String>
    where
        Self: Sized;
    async fn run(
        &mut self,
        namespace: String,
        flow_id: String,
        execution_context: ExecutionContext,
    ) -> (RunStatus, ExecutionContext);
    async fn resume(&mut self, namespace: String, flow_id: String)
    -> (RunStatus, ExecutionContext);
    async fn get_context(&self, namespace: String, flow_id: String) -> ExecutionContext;
    async fn attach_context(
        &mut self,
        namespace: String,
        flow_id: String,
        key: String,
        value: String,
    ) -> Result<(), String>;
}

#[derive(Serialize, Deserialize, WeilType)]
pub struct VyomaRecourseStepAgent {
    contexts: WeilMap<String, String>,
}

#[smart_contract]
impl VyomaRecourseStepAgentContract for VyomaRecourseStepAgent {
    #[constructor]
    fn new() -> Result<Self, String> {
        Ok(Self {
            contexts: WeilMap::new(WeilId(0)),
        })
    }

    #[mutate]
    async fn run(
        &mut self,
        namespace: String,
        flow_id: String,
        execution_context: ExecutionContext,
    ) -> (RunStatus, ExecutionContext) {
        let (status, mut context) = run_control_flow(execution_context);
        let Ok(key) = flow_key(&namespace, &flow_id) else {
            context
                .context
                .insert("control_error".into(), "invalid_flow_identity".into());
            return (RunStatus::Failed, context);
        };
        persist_if_pending(&mut self.contexts, key, &status, &context);
        (status, context)
    }

    #[mutate]
    async fn resume(
        &mut self,
        namespace: String,
        flow_id: String,
    ) -> (RunStatus, ExecutionContext) {
        let key = flow_key(&namespace, &flow_id).expect("valid flow identity required");
        let context = load_context(&self.contexts, &key);
        let (status, context) = run_control_flow(context);
        persist_if_pending(&mut self.contexts, key, &status, &context);
        (status, context)
    }

    #[query]
    async fn get_context(&self, namespace: String, flow_id: String) -> ExecutionContext {
        let key = flow_key(&namespace, &flow_id).expect("valid flow identity required");
        load_context(&self.contexts, &key)
    }

    #[mutate]
    async fn attach_context(
        &mut self,
        namespace: String,
        flow_id: String,
        key: String,
        value: String,
    ) -> Result<(), String> {
        let flow_key = flow_key(&namespace, &flow_id)?;
        let mut execution_context = load_optional_context(&self.contexts, &flow_key)?
            .ok_or_else(|| "No execution context found".to_string())?;
        if execution_context.context.len() >= MAX_CONTEXT_SIZE
            && !execution_context.context.contains_key(&key)
        {
            return Err("Context size limit reached".into());
        }
        execution_context.context.insert(key, value);
        self.contexts.insert(
            flow_key,
            serde_json::to_string(&execution_context).map_err(|error| error.to_string())?,
        );
        Ok(())
    }
}

fn run_control_flow(mut context: ExecutionContext) -> (RunStatus, ExecutionContext) {
    loop {
        let Some(step) = context.step.clone() else {
            return (RunStatus::Done, context);
        };
        match step {
            TravelRecourseStep::TravelCaseSnapshot => {
                if !required_commitments_present(&context.context) {
                    context
                        .context
                        .insert("control_error".into(), "missing_required_commitment".into());
                    return (RunStatus::Failed, context);
                }
                context
                    .context
                    .insert("travel_case_snapshot".into(), "committed".into());
                context.step = Some(TravelRecourseStep::ItineraryAuthorityAssessment);
            }
            TravelRecourseStep::ItineraryAuthorityAssessment => {
                context
                    .context
                    .insert("itinerary_authority_assessment".into(), "committed".into());
                context.step = Some(TravelRecourseStep::TravelerRemedyAuthority);
                return (RunStatus::Pending, context);
            }
            TravelRecourseStep::TravelerRemedyAuthority => {
                let Some(raw_decision) = context.context.get("human_recourse_decision") else {
                    return (RunStatus::Pending, context);
                };
                if !valid_human_decision(raw_decision) {
                    context
                        .context
                        .insert("control_error".into(), "invalid_human_decision".into());
                    return (RunStatus::Failed, context);
                }
                context
                    .context
                    .insert("traveler_remedy_authority".into(), "recorded".into());
                context.step = Some(TravelRecourseStep::ProviderResolution);
            }
            TravelRecourseStep::ProviderResolution => {
                context
                    .context
                    .insert("provider_resolution".into(), "released".into());
                context.step = None;
                return (RunStatus::Done, context);
            }
        }
    }
}

fn required_commitments_present(context: &BTreeMap<String, String>) -> bool {
    [
        "case_ref",
        "workflow_version",
        "agent_release_sha256",
        "authority_sha256",
        "challenged_action_sha256",
        "operator_case_sha256",
        "human_gate_ref",
    ]
    .iter()
    .all(|key| context.get(*key).is_some_and(|value| !value.is_empty()))
}

fn valid_human_decision(raw: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(raw) else {
        return false;
    };
    let present = |key: &str| {
        value
            .get(key)
            .and_then(serde_json::Value::as_str)
            .is_some_and(|item| !item.is_empty())
    };
    let action_allowed = value
        .get("action")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|action| {
            matches!(
                action,
                "void_ticket" | "seek_refund" | "dispute_charge" | "escalate"
            )
        });
    action_allowed
        && [
            "review_ref",
            "reviewer_ref_sha256",
            "reviewer_role",
            "rationale_sha256",
            "decided_at",
        ]
        .iter()
        .all(|key| present(key))
}

fn persist_if_pending(
    contexts: &mut WeilMap<String, String>,
    key: String,
    status: &RunStatus,
    context: &ExecutionContext,
) {
    if *status == RunStatus::Pending {
        contexts.insert(
            key,
            serde_json::to_string(context).expect("bounded execution context must serialize"),
        );
    } else {
        contexts.remove(&key);
    }
}

fn flow_key(namespace: &str, flow_id: &str) -> Result<String, String> {
    for (name, component) in [("namespace", namespace), ("flow_id", flow_id)] {
        if component.is_empty() || component.len() > MAX_KEY_COMPONENT_SIZE {
            return Err(format!("{name} has an invalid length"));
        }
        if !component
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
        {
            return Err(format!("{name} contains a reserved character"));
        }
    }
    Ok(format!("{namespace}_{flow_id}"))
}

fn load_optional_context(
    contexts: &WeilMap<String, String>,
    key: &str,
) -> Result<Option<ExecutionContext>, String> {
    contexts
        .get(&key.to_owned())
        .map(|context| serde_json::from_str(&context).map_err(|error| error.to_string()))
        .transpose()
}

fn load_context(contexts: &WeilMap<String, String>, key: &str) -> ExecutionContext {
    load_optional_context(contexts, key)
        .expect("StepAgent context lookup failed")
        .expect("No execution context found")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn context() -> ExecutionContext {
        ExecutionContext {
            step: Some(TravelRecourseStep::TravelCaseSnapshot),
            answers: Vec::new(),
            prompt_plan: PromptPlan {
                prompts: BTreeMap::new(),
            },
            model: Model::GPT_5POINT1,
            model_key: None,
            context: [
                ("case_ref", "case-synthetic-1"),
                ("workflow_version", "vyoma-recourse@3.0.0"),
                ("agent_release_sha256", "agent-release-sha"),
                ("authority_sha256", "authority-sha"),
                ("challenged_action_sha256", "action-sha"),
                ("operator_case_sha256", "operator-case-sha"),
                ("human_gate_ref", "traveler-remedy-review-required"),
            ]
            .into_iter()
            .map(|(key, value)| (key.into(), value.into()))
            .collect(),
        }
    }

    #[test]
    fn pauses_at_traveler_remedy_authority() {
        let (status, context) = run_control_flow(context());
        assert_eq!(status, RunStatus::Pending);
        assert_eq!(
            context.step,
            Some(TravelRecourseStep::TravelerRemedyAuthority)
        );
    }

    #[test]
    fn valid_human_decision_releases_provider_resolution() {
        let (_, mut context) = run_control_flow(context());
        context.context.insert(
            "human_recourse_decision".into(),
            serde_json::json!({
                "review_ref": "review-synthetic-1",
                "action": "void_ticket",
                "reviewer_ref_sha256": "reviewer-sha",
                "reviewer_role": "traveler_recourse_specialist",
                "rationale_sha256": "rationale-sha",
                "decided_at": "2026-09-01T00:00:00Z"
            })
            .to_string(),
        );
        let (status, context) = run_control_flow(context);
        assert_eq!(status, RunStatus::Done);
        assert_eq!(context.step, None);
    }

    #[test]
    fn missing_commitment_fails_closed() {
        let mut input = context();
        input.context.remove("authority_sha256");
        let (status, context) = run_control_flow(input);
        assert_eq!(status, RunStatus::Failed);
        assert_eq!(
            context.context.get("control_error").map(String::as_str),
            Some("missing_required_commitment")
        );
    }
}
