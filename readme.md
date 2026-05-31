# MathBattle Application Setup

## Prerequisites

Before starting the application, ensure the following are installed and configured:

* Docker Desktop
* Access to edit your system hosts file

## Update Hosts File

Add the following entry to your hosts file:

```text
127.0.0.1 play.mathbattle
```

### Windows

Edit:

```text
C:\Windows\System32\drivers\etc\hosts
```

### Linux/macOS

Edit:

```text
/etc/hosts
```

---

# Application Setup

## Environment Configuration

Navigate to the application root directory and create a `.env` file using `.env.example` as a reference:

```bash
cp .env.example .env
```

Update the environment variables as required for your local setup.

## Start the Application

From the application root directory, run:

```bash
docker compose up -d --build
```

Once the containers are running, access the application at:

```text
https://play.mathbattle/
```

---

# Observability Setup (Optional)

## Prerequisites

* A Discord webhook URL

## Environment Configuration

Navigate to the `observability` directory and create a separate `.env` file using the provided example file:

```bash
cd observability
cp .env.example .env
```

Configure the required environment variables, including the Discord webhook URL.

## Start Observability Services

From the `observability` directory, run:

```bash
docker compose up -d
```

This will start the observability stack and enable Discord notifications based on the configured webhook.
