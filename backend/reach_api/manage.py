import argparse
import sys
from getpass import GetPassWarning, getpass
from warnings import catch_warnings, simplefilter

from sqlalchemy.exc import SQLAlchemyError

from reach_api.identity.accounts import bootstrap, provision, update_account
from reach_api.identity.google_accounts import manage_google_link
from reach_api.identity.roles import Role
from reach_api.persistence.database import database_engine, postgres_url
from reach_api.settings import Settings


def main() -> None:
    parser = argparse.ArgumentParser(description="Host-restricted REACH account administration")
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("bootstrap", "provision", "assign-role", "disable", "google-approve", "google-cancel", "google-revoke"):
        subcommand = commands.add_parser(command)
        subcommand.add_argument("username")
        if command != "bootstrap":
            subcommand.add_argument("--operator", required=True)
        if command in {"provision", "assign-role"}:
            subcommand.add_argument("--role", type=Role, choices=list(Role), required=True)
        if command == "google-approve":
            subcommand.add_argument("--minutes", type=int, default=30)
    args = parser.parse_args()
    if not sys.stdin.isatty():
        raise SystemExit("Run account management from an interactive operator terminal.")

    try:
        engine = database_engine(postgres_url(Settings().database_url))
    except ValueError:
        raise SystemExit("Invalid REACH database or environment configuration.") from None
    try:
        with catch_warnings():
            simplefilter("error", GetPassWarning)
            credential = getpass("Operator password: ") if args.command != "bootstrap" else ""
            if args.command in {"bootstrap", "provision"}:
                password = getpass("New account password: ")
                if password != getpass("Confirm new password: "):
                    raise ValueError("Passwords did not match.")
                if args.command == "bootstrap":
                    bootstrap(engine, args.username, password)
                else:
                    provision(engine, args.operator, credential, args.username, password, args.role)
            elif args.command.startswith("google-"):
                email = getpass("Approved Google address: ") if args.command == "google-approve" else None
                manage_google_link(engine, args.operator, credential, args.username,
                                   args.command.removeprefix("google-"), email=email,
                                   minutes=getattr(args, "minutes", 30))
            else:
                update_account(engine, args.operator, credential, args.username,
                               role=getattr(args, "role", None), disable=args.command == "disable")
    except (GetPassWarning, EOFError):
        raise SystemExit("A secure password prompt was unavailable.") from None
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    except SQLAlchemyError:
        raise SystemExit("The account command could not be completed. Check database readiness.") from None
    finally:
        engine.dispose()
    print("Account operation complete.")


if __name__ == "__main__":
    main()
