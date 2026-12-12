use serde::{Deserialize, Serialize};

use crate::domain::entities::RentCurrency;
use crate::domain::error::DomainError;

/// Monthly rent specification in CLP or UF, plus optional gastos comunes (CLP).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct RentSpec {
    /// Monthly rent amount: whole CLP if `RentCurrency::Clp`, or UF value if `RentCurrency::Uf`.
    pub rent_amount: f64,
    pub rent_currency: RentCurrency,
    /// Optional UF value in CLP (required when `rent_currency == RentCurrency::Uf`).
    pub uf_value_clp: Option<f64>,
    pub common_expenses_clp: i64,
    pub include_common_expenses: bool,
}

impl RentSpec {
    /// Converts the monthly housing obligation into CLP.
    pub fn monthly_obligation_clp(&self) -> Result<i64, DomainError> {
        if self.rent_amount <= 0.0 {
            return Err(DomainError::Validation(
                "El monto de arriendo debe ser mayor a cero".to_string(),
            ));
        }

        let base_rent_clp = match self.rent_currency {
            RentCurrency::Clp => self.rent_amount.round() as i64,
            RentCurrency::Uf => {
                let uf = self.uf_value_clp.ok_or_else(|| {
                    DomainError::Validation(
                        "Se requiere valor de la UF en CLP para calcular arriendo en UF"
                            .to_string(),
                    )
                })?;
                if uf <= 0.0 {
                    return Err(DomainError::Validation(
                        "El valor de la UF debe ser mayor a cero".to_string(),
                    ));
                }
                (self.rent_amount * uf).round() as i64
            }
        };

        let gc = if self.include_common_expenses {
            self.common_expenses_clp.max(0)
        } else {
            0
        };

        Ok(base_rent_clp + gc)
    }
}

/// Recent monthly net income observations for a single applicant or co-applicant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApplicantIncomeSeries {
    /// Recent monthly net salaries (`renta líquida`) in CLP.
    pub monthly_net_incomes_clp: Vec<i64>,
}

impl ApplicantIncomeSeries {
    pub fn average_clp(&self) -> Option<i64> {
        if self.monthly_net_incomes_clp.is_empty() {
            return None;
        }
        let sum: i128 = self
            .monthly_net_incomes_clp
            .iter()
            .map(|&v| i128::from(v.max(0)))
            .sum();
        Some((sum / self.monthly_net_incomes_clp.len() as i128) as i64)
    }

    pub fn minimum_clp(&self) -> Option<i64> {
        self.monthly_net_incomes_clp
            .iter()
            .copied()
            .map(|v| v.max(0))
            .min()
    }
}

/// Deterministic rent-to-income calculation output.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IncomeRatioReport {
    pub monthly_obligation_clp: i64,
    pub combined_average_income_clp: i64,
    pub combined_minimum_income_clp: i64,
    pub average_ratio: f64,
    pub minimum_ratio: f64,
    pub required_multiplier: f64,
    pub meets_average_rule: bool,
    pub meets_minimum_rule: bool,
    pub used_co_applicant: bool,
}

/// Computes exact rent-to-income ratios using both average and minimum recent net salary,
/// optionally aggregating a co-applicant (`complemento de renta`).
pub fn calculate_income_ratio(
    rent: &RentSpec,
    required_multiplier: f64,
    primary: &ApplicantIncomeSeries,
    co_applicant: Option<&ApplicantIncomeSeries>,
    allow_co_applicant: bool,
) -> Result<IncomeRatioReport, DomainError> {
    if required_multiplier <= 0.0 {
        return Err(DomainError::Validation(
            "El multiplicador de renta requerido debe ser mayor a cero".to_string(),
        ));
    }

    let monthly_obligation_clp = rent.monthly_obligation_clp()?;

    let primary_avg = primary.average_clp().unwrap_or(0);
    let primary_min = primary.minimum_clp().unwrap_or(0);

    let (co_avg, co_min, used_co_applicant) = match (allow_co_applicant, co_applicant) {
        (true, Some(co)) if !co.monthly_net_incomes_clp.is_empty() => (
            co.average_clp().unwrap_or(0),
            co.minimum_clp().unwrap_or(0),
            true,
        ),
        _ => (0, 0, false),
    };

    let combined_average_income_clp = primary_avg + co_avg;
    let combined_minimum_income_clp = primary_min + co_min;

    let obligation_f64 = monthly_obligation_clp as f64;
    let average_ratio = combined_average_income_clp as f64 / obligation_f64;
    let minimum_ratio = combined_minimum_income_clp as f64 / obligation_f64;

    Ok(IncomeRatioReport {
        monthly_obligation_clp,
        combined_average_income_clp,
        combined_minimum_income_clp,
        average_ratio,
        minimum_ratio,
        required_multiplier,
        meets_average_rule: average_ratio + f64::EPSILON >= required_multiplier,
        meets_minimum_rule: minimum_ratio + f64::EPSILON >= required_multiplier,
        used_co_applicant,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculates_clp_ratio_without_gastos_comunes() {
        let rent = RentSpec {
            rent_amount: 600_000.0,
            rent_currency: RentCurrency::Clp,
            uf_value_clp: None,
            common_expenses_clp: 120_000,
            include_common_expenses: false,
        };
        let primary = ApplicantIncomeSeries {
            monthly_net_incomes_clp: vec![2_100_000, 1_950_000, 1_950_000],
        };

        let report = calculate_income_ratio(&rent, 3.0, &primary, None, false).unwrap();
        assert_eq!(report.monthly_obligation_clp, 600_000);
        assert_eq!(report.combined_average_income_clp, 2_000_000);
        assert_eq!(report.combined_minimum_income_clp, 1_950_000);
        assert!(report.meets_average_rule);
        assert!(report.meets_minimum_rule);
        assert!((report.average_ratio - 3.3333).abs() < 0.01);
        assert!((report.minimum_ratio - 3.25).abs() < 0.01);
    }

    #[test]
    fn calculates_uf_rent_with_gastos_comunes_and_complemento_de_renta() {
        let rent = RentSpec {
            rent_amount: 20.0,
            rent_currency: RentCurrency::Uf,
            uf_value_clp: Some(38_000.0),
            common_expenses_clp: 140_000,
            include_common_expenses: true,
        };
        // Obligation = 20 * 38_000 + 140_000 = 900_000 CLP; 3x = 2_700_000 CLP
        let primary = ApplicantIncomeSeries {
            monthly_net_incomes_clp: vec![1_600_000, 1_600_000, 1_600_000],
        };
        let co = ApplicantIncomeSeries {
            monthly_net_incomes_clp: vec![1_200_000, 1_100_000, 1_300_000],
        };

        let report = calculate_income_ratio(&rent, 3.0, &primary, Some(&co), true).unwrap();
        assert_eq!(report.monthly_obligation_clp, 900_000);
        assert_eq!(report.combined_average_income_clp, 2_800_000);
        assert_eq!(report.combined_minimum_income_clp, 2_700_000);
        assert!(report.used_co_applicant);
        assert!(report.meets_average_rule);
        assert!(report.meets_minimum_rule);
    }

    #[test]
    fn ignores_co_applicant_when_complemento_not_allowed() {
        let rent = RentSpec {
            rent_amount: 700_000.0,
            rent_currency: RentCurrency::Clp,
            uf_value_clp: None,
            common_expenses_clp: 0,
            include_common_expenses: false,
        };
        let primary = ApplicantIncomeSeries {
            monthly_net_incomes_clp: vec![1_500_000, 1_500_000],
        };
        let co = ApplicantIncomeSeries {
            monthly_net_incomes_clp: vec![1_500_000, 1_500_000],
        };

        let report = calculate_income_ratio(&rent, 3.0, &primary, Some(&co), false).unwrap();
        assert!(!report.used_co_applicant);
        assert!(!report.meets_average_rule);
        assert_eq!(report.combined_average_income_clp, 1_500_000);
    }

    #[test]
    fn requires_uf_value_for_uf_currency() {
        let rent = RentSpec {
            rent_amount: 18.0,
            rent_currency: RentCurrency::Uf,
            uf_value_clp: None,
            common_expenses_clp: 0,
            include_common_expenses: false,
        };
        let primary = ApplicantIncomeSeries {
            monthly_net_incomes_clp: vec![2_000_000],
        };
        assert!(calculate_income_ratio(&rent, 3.0, &primary, None, false).is_err());
    }
}
