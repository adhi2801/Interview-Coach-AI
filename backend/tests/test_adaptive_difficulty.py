"""
Tests for AdaptiveDifficultyEngine's category-classification helpers.
update_elo is already covered in test_elo.py — not duplicated here.
"""
import pytest
from engines.adaptive_difficulty import AdaptiveDifficultyEngine


@pytest.fixture
def engine():
    """Instance without running __init__ (no API client / vector store needed)."""
    return AdaptiveDifficultyEngine.__new__(AdaptiveDifficultyEngine)


class TestClassifyTopicName:
    """_classify_topic_name does simple substring matching against
    VALID_CATEGORIES, falling back to 'system_design'."""

    def test_matches_known_category_substring(self, engine):
        assert engine._classify_topic_name("distributed_systems_basics") == "distributed_systems"

    def test_matches_category_regardless_of_position(self, engine):
        assert engine._classify_topic_name("intro_to_security_fundamentals") == "security"

    def test_falls_back_to_system_design_when_no_match(self, engine):
        assert engine._classify_topic_name("completely_unrelated_topic_xyz") == "system_design"

    def test_is_case_insensitive(self, engine):
        assert engine._classify_topic_name("OOP_Principles") == "oop"
