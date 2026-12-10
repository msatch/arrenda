use std::fmt;

use crate::domain::error::DomainError;

/// Validated Chilean RUT (Rol Único Tributario).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Rut {
    body: u32,
    check_digit: char,
}

impl Rut {
    /// Parses a Chilean RUT in any common format (`12.345.678-5`, `12345678-5`,
    /// `123456785`, lowercase `k`), validates its Modulo-11 check digit, and
    /// returns a normalized `Rut`.
    pub fn parse(input: &str) -> Result<Self, DomainError> {
        let cleaned: String = input
            .chars()
            .filter(|c| !matches!(c, '.' | '-' | ' '))
            .map(|c| c.to_ascii_uppercase())
            .collect();

        if cleaned.len() < 2 {
            return Err(DomainError::Validation(format!(
                "RUT inválido (demasiado corto): '{input}'"
            )));
        }

        let (body_str, dv_str) = cleaned.split_at(cleaned.len() - 1);
        let check_digit = dv_str
            .chars()
            .next()
            .ok_or_else(|| DomainError::Validation(format!("RUT sin dígito verificador: '{input}'")))?;

        if !body_str.chars().all(|c| c.is_ascii_digit()) {
            return Err(DomainError::Validation(format!(
                "El cuerpo del RUT debe contener solo dígitos: '{input}'"
            )));
        }

        if !(check_digit.is_ascii_digit() || check_digit == 'K') {
            return Err(DomainError::Validation(format!(
                "Dígito verificador inválido en RUT: '{input}'"
            )));
        }

        let body: u32 = body_str.parse().map_err(|_| {
            DomainError::Validation(format!("Cuerpo numérico de RUT fuera de rango: '{input}'"))
        })?;

        if body == 0 {
            return Err(DomainError::Validation(format!(
                "RUT no puede ser cero: '{input}'"
            )));
        }

        let expected = compute_check_digit(body);
        if check_digit != expected {
            return Err(DomainError::Validation(format!(
                "Dígito verificador no coincide para RUT '{input}' (esperado '{expected}')"
            )));
        }

        Ok(Self { body, check_digit })
    }

    /// Returns the numeric body without check digit (e.g. `12345678`).
    pub fn body(&self) -> u32 {
        self.body
    }

    /// Returns the normalized uppercase check digit (`'0'..='9'` or `'K'`).
    pub fn check_digit(&self) -> char {
        self.check_digit
    }

    /// Formats the RUT in standard Chilean display notation: `12.345.678-K`.
    pub fn formatted(&self) -> String {
        let digits = self.body.to_string();
        let mut with_dots = String::with_capacity(digits.len() + 3);
        let len = digits.len();

        for (idx, ch) in digits.chars().enumerate() {
            if idx > 0 && (len - idx) % 3 == 0 {
                with_dots.push('.');
            }
            with_dots.push(ch);
        }

        format!("{with_dots}-{}", self.check_digit)
    }

    /// Formats the RUT in compact canonical form without dots: `12345678-K`.
    pub fn compact(&self) -> String {
        format!("{}-{}", self.body, self.check_digit)
    }
}

impl fmt::Display for Rut {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.formatted())
    }
}

/// Computes the Chilean Modulo-11 check digit for a RUT body.
pub fn compute_check_digit(mut body: u32) -> char {
    let mut sum: u32 = 0;
    let mut factor: u32 = 2;

    while body > 0 {
        sum += (body % 10) * factor;
        body /= 10;
        factor = if factor == 7 { 2 } else { factor + 1 };
    }

    match 11 - (sum % 11) {
        11 => '0',
        10 => 'K',
        digit => char::from_digit(digit, 10).unwrap_or('0'),
    }
}

/// Convenience helper returning `true` if `input` is a valid Chilean RUT.
pub fn is_valid_rut(input: &str) -> bool {
    Rut::parse(input).is_ok()
}

/// Formats a valid RUT into `12.345.678-K` or returns a `DomainError`.
pub fn format_rut(input: &str) -> Result<String, DomainError> {
    Ok(Rut::parse(input)?.formatted())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_formats_standard_ruts() {
        let rut = Rut::parse("12.345.678-5").expect("valid RUT");
        assert_eq!(rut.body(), 12_345_678);
        assert_eq!(rut.check_digit(), '5');
        assert_eq!(rut.formatted(), "12.345.678-5");
        assert_eq!(rut.compact(), "12345678-5");
    }

    #[test]
    fn parses_unformatted_and_lowercase_k() {
        let rut = Rut::parse("76000006k").expect("valid company RUT with K");
        assert_eq!(rut.formatted(), "76.000.006-K");
        assert_eq!(rut.check_digit(), 'K');
    }

    #[test]
    fn parses_zero_check_digit_rut() {
        let rut = Rut::parse("76.000.000-0").expect("valid company RUT with 0");
        assert_eq!(rut.formatted(), "76.000.000-0");
        assert_eq!(rut.check_digit(), '0');
    }

    #[test]
    fn parses_short_seven_digit_rut() {
        let dv = compute_check_digit(6_543_210);
        let raw = format!("6543210-{dv}");
        let rut = Rut::parse(&raw).expect("valid 7-digit RUT");
        assert_eq!(rut.formatted(), format!("6.543.210-{dv}"));
    }

    #[test]
    fn rejects_invalid_check_digit() {
        assert!(!is_valid_rut("12.345.678-9"));
        assert!(Rut::parse("12.345.678-K").is_err());
    }

    #[test]
    fn rejects_malformed_inputs() {
        assert!(Rut::parse("").is_err());
        assert!(Rut::parse("1").is_err());
        assert!(Rut::parse("0-0").is_err());
        assert!(Rut::parse("12.34A.678-5").is_err());
        assert!(Rut::parse("12.345.678-X").is_err());
    }
}
