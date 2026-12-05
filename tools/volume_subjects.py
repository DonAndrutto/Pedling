"""Read the volume subject from the heading on the first printed catalogue folio."""
import re


# These catalogues introduce further cycles partway through the subject. Strip
# only the attested provenance phrases, preserving the original conjunctions.
ADDITIONAL_REVELATION_SITES = {
    11: (
        "སྐུ་རྗེས་རྡོ་རྗེ་བརྩེགས་པའི་བྲག་ནས་སྤྱན་དྲངས་པའི་",
        "སྨན་མདོའི་གཏེར་མ་",
        "བྲག་དམར་རྡོ་བོའི་གཏེར་མ་",
    ),
    12: ("བུམ་ཐང་རི་མོ་ཅན་ནས་སྤྱན་དྲངས་པའི་",),
    15: ("བུམ་ཐང་རྩེ་ལུང་གི་སྒོ་སྲུང་མཆན་འོག་ནས་བཏོན་པའི་",),
}


def volume_subject(number, letter, opening_text):
    # The bracketed volume signature closes the heading, including in Da where
    # the catalogue names four cycles separated by shads.
    heading, signature, _ = opening_text.partition(f"༼{letter}༽")
    if number == 9:
        # Ta describes the treasure's rediscovery before naming the cycle.
        marker = "པད་གླིང་ལ་ཡང་གཏེར་དུ་བབས་པ་"
    elif number <= 15:
        marker = "ནས་སྤྱན་དྲངས་པའི་"
    else:
        marker = "པདྨ་གླིང་པའི་"
    _, introduction, subject = heading.partition(marker)
    if not signature or not introduction or not subject.strip():
        raise ValueError(f"Cannot locate subject in volume {number:02d}'s opening catalogue")

    for phrase in ADDITIONAL_REVELATION_SITES.get(number, ()):
        if subject.count(phrase) != 1:
            raise ValueError(f"Cannot locate revelation site in volume {number:02d}'s catalogue")
        subject = subject.replace(phrase, "")

    # Remove the closing phrase “volume of …” and its dependent genitive.
    return re.sub(r"(?:འི|་གྱི)?་གླེགས་བམ[་།]?$", "་", subject.strip())
