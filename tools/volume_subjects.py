"""Read the volume subject from the heading on the first printed catalogue folio."""
import re


def volume_subject(number, letter, opening_text):
    # The bracketed volume signature closes the heading, including in Da where
    # the catalogue names four cycles separated by shads.
    heading, signature, _ = opening_text.partition(f"༼{letter}༽")
    if number == 1:
        # Ka opens with directions to the whole collection before its own subject.
        marker = "སྡེ་ཚན་དུ་དབྱེ་བའི་ཐོག་མར་"
    elif number == 9:
        # Ta opens directly with the place and names an earlier revealer.
        marker = "སྭསྟི།"
    elif number <= 15:
        marker = "པདྨ་གླིང་པས་"
    else:
        marker = "པདྨ་གླིང་པའི་"
    _, introduction, subject = heading.partition(marker)
    if not signature or not introduction or not subject.strip():
        raise ValueError(f"Cannot locate subject in volume {number:02d}'s opening catalogue")

    # Remove the closing phrase “volume of …” and its dependent genitive.
    # All geographic details, cycle names, and part designations are retained.
    return re.sub(r"(?:འི|་གྱི)?་གླེགས་བམ[་།]?$", "་", subject.strip())
