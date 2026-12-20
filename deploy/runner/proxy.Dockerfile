FROM mirror.gcr.io/library/alpine:3
RUN apk add --no-cache squid
COPY squid.conf /etc/squid/squid.conf
USER squid
# Every request, allowed or refused, goes to the container's output.
CMD ["sh", "-c", "touch /var/log/squid/access.log && tail -F /var/log/squid/access.log & exec squid --foreground -f /etc/squid/squid.conf"]
