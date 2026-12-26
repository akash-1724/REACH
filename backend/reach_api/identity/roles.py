from enum import StrEnum


class Role(StrEnum):
    AFFECTED_INDIVIDUAL = "affected_individual"
    AUTHORISED_CAREGIVER = "authorised_caregiver"
    RESCUE_TEAM = "rescue_team"
    VOLUNTEER = "volunteer"
    SHELTER_MANAGER = "shelter_manager"
    DISASTER_COORDINATOR = "disaster_coordinator"
    ADMINISTRATOR = "administrator"
