FROM alpine:3

# Python für den kleinen Schaltdienst, ssh nur für den einen Befehl "Herunterfahren"
RUN apk add --no-cache python3 openssh-client-default \
 && adduser -D -H -u 1000 pcctl

COPY pcctl.py /pcctl.py
USER pcctl
CMD ["python3", "-u", "/pcctl.py"]
