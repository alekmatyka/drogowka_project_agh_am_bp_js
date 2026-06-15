package DataModel;

import com.fasterxml.jackson.databind.JsonNode;

public class StreetProperties {
    private String id;
    private String name = null;
    private WayDirection wayDirection;
    private int speedLimit;

    private String highway;

    public StreetProperties(JsonNode properties){

        this.id = properties.get("@id").textValue();
        if(!properties.path("name").isMissingNode())
            this.name = properties.get("name").textValue();
        else this.name = id;

        if(!properties.path("oneway").isMissingNode()){
            String oneway = properties.get("oneway").textValue();
            if(oneway.equals("yes"))this.wayDirection = WayDirection.ONEWAY_FORWARD;
            else if(oneway.equals("no")) this.wayDirection = WayDirection.TWOWAY;
            else this.wayDirection = WayDirection.ONEWAY_BACKWARD;
        } else this.wayDirection = WayDirection.TWOWAY;

        if(properties.path("maxspeed").isMissingNode()) this.speedLimit = 50;
        else this.speedLimit = Integer.parseInt(properties.get("maxspeed").textValue());

        if(!properties.path("highway").isMissingNode()){
            this.highway = properties.get("highway").textValue();
        }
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

    public String getHighway() {
        return this.highway;
    }

    @Override
    public String toString() {
        return "StreetProperties{" +
                "id='" + id + '\'' +
                ", name='" + name + '\'' +
                ", wayDirection=" + wayDirection +
                ", speedLimit=" + speedLimit +
                ", highway='" + highway + '\'' +
                '}';
    }
}
