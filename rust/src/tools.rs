//! Bundled reference data for the Instilling calculator.

#[tauri::command]
pub fn instill_data() -> Result<serde_json::Value, String> {
    serde_json::from_str(include_str!("tool-data/instill.json")).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn instill_recipes_point_at_known_notables_and_emotions() {
        let data = super::instill_data().expect("bundled data");
        let emotions = data["emotions"].as_array().expect("emotions").len();
        let notables: std::collections::HashSet<_> = data["notables"]
            .as_array()
            .expect("notables")
            .iter()
            .filter_map(|row| row["id"].as_u64())
            .collect();
        let recipes = data["recipes"].as_array().expect("recipes");
        assert_eq!(recipes.len(), 875);
        for recipe in recipes {
            let recipe = recipe.as_array().expect("recipe pair");
            assert_eq!(recipe[0].as_array().expect("emotions").len(), 3);
            assert!(recipe[0]
                .as_array()
                .unwrap()
                .iter()
                .all(|emotion| emotion.as_u64().is_some_and(|i| (i as usize) < emotions)));
            assert!(notables.contains(&recipe[1].as_u64().expect("notable id")));
        }
    }
}
