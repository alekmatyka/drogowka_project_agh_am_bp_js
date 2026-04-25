package org.example.DataModel;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.Optional;

public class StreetProperties {
    private String id;
    private String name = null;
    private WayDirection wayDirection;
    private int speedLimit;

    public StreetProperties(JsonNode properties){
        this.id = properties.get("@id").textValue();
        if(!properties.path("name").isMissingNode())
            this.name = properties.get("name").textValue();
        else this.name = id;

        if(!properties.path("oneway").isMissingNode()){
            String oneway = properties.get("oneway").textValue();
            if(oneway.equals("yes"))this.wayDirection = WayDirection.ONEWAY_FORWARD;
            else this.wayDirection = WayDirection.ONEWAY_BACKWARD;
        } else this.wayDirection = WayDirection.TWOWAY;

        if(properties.path("maxspeed").isMissingNode()) this.speedLimit = 50;
        else this.speedLimit = Integer.parseInt(properties.get("maxspeed").textValue());
    }

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public WayDirection getWayDirection() {
        return wayDirection;
    }

    public int getSpeedLimit() {
        return speedLimit;
    }

    @Override
    public String toString() {
        return "StreetProperties{" +
                "id='" + id + '\'' +
                ", name='" + name + '\'' +
                ", wayDirection=" + wayDirection +
                ", speedLimit=" + speedLimit +
                '}';
    }
}
